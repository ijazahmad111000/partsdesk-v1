import { Router } from 'express';
import { query } from '../db.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

// GET /api/notifications -- a live feed the frontend polls to show alert banners/badges.
// This is an in-app notification center; wiring it to WhatsApp/SMS/email is a V2 item
// noted in the product plan and isn't implemented here.
router.get('/', async (_req, res) => {
  const [lowStock, outOfStock, overdueCustomers, overdueInstallments, supplierDue] = await Promise.all([
    query(`SELECT id, name, current_stock, minimum_stock FROM products WHERE current_stock <= minimum_stock AND current_stock > 0 AND is_active = TRUE`),
    query(`SELECT id, name FROM products WHERE current_stock <= 0 AND is_active = TRUE`),
    query(`
      SELECT c.id, c.name, MAX(EXTRACT(DAY FROM now() - s.sale_date))::int AS max_age_days,
             SUM(s.total - s.paid_amount) AS due
      FROM sales s JOIN customers c ON c.id = s.customer_id
      WHERE s.credit_amount > 0 AND s.status = 'completed' AND (s.total - s.paid_amount) > 0
        AND EXTRACT(DAY FROM now() - s.sale_date) > 30
      GROUP BY c.id, c.name`),
    query(`
      SELECT li.id, l.loan_no, c.name AS customer_name, li.due_date, li.amount_due, li.amount_paid
      FROM loan_installments li JOIN loans l ON l.id = li.loan_id JOIN customers c ON c.id = l.customer_id
      WHERE li.status != 'paid' AND li.due_date < CURRENT_DATE`),
    query(`
      SELECT s.id, s.name, COALESCE(SUM(p.due_amount),0) AS due
      FROM suppliers s JOIN purchases p ON p.supplier_id = s.id
      GROUP BY s.id, s.name HAVING COALESCE(SUM(p.due_amount),0) > 0`),
  ]);

  const notifications = [];
  lowStock.rows.forEach((p) => notifications.push({
    type: 'low_stock', severity: 'warning',
    message: `${p.name} stock below minimum (${p.current_stock}/${p.minimum_stock})`,
  }));
  outOfStock.rows.forEach((p) => notifications.push({
    type: 'out_of_stock', severity: 'critical', message: `${p.name} is out of stock`,
  }));
  overdueCustomers.rows.forEach((c) => notifications.push({
    type: 'customer_overdue', severity: 'warning',
    message: `${c.name} overdue by ${c.max_age_days} days (Rs ${Number(c.due).toLocaleString()})`,
  }));
  overdueInstallments.rows.forEach((i) => notifications.push({
    type: 'installment_overdue', severity: 'critical',
    message: `${i.customer_name} — ${i.loan_no} installment overdue (due ${new Date(i.due_date).toLocaleDateString()})`,
  }));
  supplierDue.rows.forEach((s) => notifications.push({
    type: 'supplier_due', severity: 'info',
    message: `${s.name} payment due: Rs ${Number(s.due).toLocaleString()}`,
  }));

  res.json({ count: notifications.length, notifications });
});

export default router;
