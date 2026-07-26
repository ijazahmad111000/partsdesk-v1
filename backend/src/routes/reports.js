import { Router } from 'express';
import { query } from '../db.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

// ---------------- SALES REPORTS ----------------

// GET /api/reports/sales/by-period?group=day|week|month&from=&to=
router.get('/sales/by-period', async (req, res) => {
  const { group = 'day', from, to } = req.query;
  const trunc = { day: 'day', week: 'week', month: 'month' }[group] || 'day';
  const params = []; const conditions = [`status = 'completed'`];
  if (from) { params.push(from); conditions.push(`sale_date >= $${params.length}`); }
  if (to) { params.push(to); conditions.push(`sale_date <= $${params.length}`); }
  const { rows } = await query(
    `SELECT date_trunc('${trunc}', sale_date) AS period, COUNT(*)::int AS invoices,
            COALESCE(SUM(total),0) AS total, COALESCE(SUM(paid_amount),0) AS collected,
            COALESCE(SUM(credit_amount),0) AS credit
     FROM sales WHERE ${conditions.join(' AND ')}
     GROUP BY period ORDER BY period`,
    params
  );
  res.json(rows);
});

// GET /api/reports/sales/by-customer
router.get('/sales/by-customer', async (_req, res) => {
  const { rows } = await query(`
    SELECT c.id, c.name, COUNT(s.id)::int AS invoices, COALESCE(SUM(s.total),0) AS total
    FROM sales s JOIN customers c ON c.id = s.customer_id
    WHERE s.status = 'completed'
    GROUP BY c.id, c.name ORDER BY total DESC`);
  res.json(rows);
});

// GET /api/reports/sales/by-product
router.get('/sales/by-product', async (_req, res) => {
  const { rows } = await query(`
    SELECT p.id, p.name, p.sku, SUM(si.qty) AS qty_sold, COALESCE(SUM(si.line_total),0) AS revenue
    FROM sale_items si JOIN products p ON p.id = si.product_id JOIN sales s ON s.id = si.sale_id
    WHERE s.status = 'completed'
    GROUP BY p.id, p.name, p.sku ORDER BY revenue DESC`);
  res.json(rows);
});

// GET /api/reports/sales/by-category
router.get('/sales/by-category', async (_req, res) => {
  const { rows } = await query(`
    SELECT COALESCE(pc.name, 'Uncategorized') AS category, SUM(si.qty) AS qty_sold,
           COALESCE(SUM(si.line_total),0) AS revenue
    FROM sale_items si
    JOIN products p ON p.id = si.product_id
    JOIN sales s ON s.id = si.sale_id
    LEFT JOIN product_categories pc ON pc.id = p.category_id
    WHERE s.status = 'completed'
    GROUP BY pc.name ORDER BY revenue DESC`);
  res.json(rows);
});

// GET /api/reports/sales/by-employee
router.get('/sales/by-employee', async (_req, res) => {
  const { rows } = await query(`
    SELECT u.id, u.name, COUNT(s.id)::int AS invoices, COALESCE(SUM(s.total),0) AS total
    FROM sales s JOIN users u ON u.id = s.created_by
    WHERE s.status = 'completed'
    GROUP BY u.id, u.name ORDER BY total DESC`);
  res.json(rows);
});

// GET /api/reports/sales/cash-vs-credit
router.get('/sales/cash-vs-credit', async (_req, res) => {
  const { rows } = await query(`
    SELECT payment_type, COUNT(*)::int AS invoices, COALESCE(SUM(total),0) AS total
    FROM sales WHERE status = 'completed'
    GROUP BY payment_type`);
  res.json(rows);
});

// ---------------- INVENTORY REPORTS ----------------

// GET /api/reports/inventory/valuation
router.get('/inventory/valuation', async (_req, res) => {
  const { rows } = await query(`
    SELECT p.id, p.sku, p.name, p.current_stock, p.purchase_price, p.selling_price,
           (p.current_stock * p.purchase_price) AS cost_value,
           (p.current_stock * p.selling_price) AS retail_value
    FROM products p WHERE p.is_active = TRUE ORDER BY cost_value DESC`);
  const totals = rows.reduce((acc, r) => ({
    cost_value: acc.cost_value + Number(r.cost_value),
    retail_value: acc.retail_value + Number(r.retail_value),
  }), { cost_value: 0, retail_value: 0 });
  res.json({ items: rows, totals });
});

// GET /api/reports/inventory/low-stock, out-of-stock
router.get('/inventory/low-stock', async (_req, res) => {
  const { rows } = await query(`SELECT * FROM products WHERE current_stock <= minimum_stock AND is_active = TRUE ORDER BY current_stock ASC`);
  res.json(rows);
});
router.get('/inventory/out-of-stock', async (_req, res) => {
  const { rows } = await query(`SELECT * FROM products WHERE current_stock <= 0 AND is_active = TRUE ORDER BY name`);
  res.json(rows);
});

// GET /api/reports/inventory/fast-moving?days=30&limit=20
router.get('/inventory/fast-moving', async (req, res) => {
  const days = Number(req.query.days || 30);
  const limit = Number(req.query.limit || 20);
  const { rows } = await query(`
    SELECT p.id, p.name, p.sku, SUM(si.qty) AS qty_sold
    FROM sale_items si JOIN sales s ON s.id = si.sale_id JOIN products p ON p.id = si.product_id
    WHERE s.sale_date >= CURRENT_DATE - $1::int AND s.status = 'completed'
    GROUP BY p.id, p.name, p.sku ORDER BY qty_sold DESC LIMIT $2`, [days, limit]);
  res.json(rows);
});

// GET /api/reports/inventory/dead-stock?days=90 -- products with no sales in the window
router.get('/inventory/dead-stock', async (req, res) => {
  const days = Number(req.query.days || 90);
  const { rows } = await query(`
    SELECT p.id, p.sku, p.name, p.current_stock, p.updated_at
    FROM products p
    WHERE p.is_active = TRUE AND p.current_stock > 0 AND p.id NOT IN (
      SELECT si.product_id FROM sale_items si JOIN sales s ON s.id = si.sale_id
      WHERE s.sale_date >= CURRENT_DATE - $1::int AND s.status = 'completed'
    )
    ORDER BY p.updated_at ASC`, [days]);
  res.json(rows);
});

// GET /api/reports/inventory/stock-movement?product_id=
router.get('/inventory/stock-movement', async (req, res) => {
  const { product_id, from, to } = req.query;
  const params = []; const conditions = ['1=1'];
  if (product_id) { params.push(product_id); conditions.push(`sm.product_id = $${params.length}`); }
  if (from) { params.push(from); conditions.push(`sm.created_at >= $${params.length}`); }
  if (to) { params.push(to); conditions.push(`sm.created_at <= $${params.length}`); }
  const { rows } = await query(
    `SELECT sm.*, p.name AS product_name, p.sku FROM stock_movements sm
     JOIN products p ON p.id = sm.product_id
     WHERE ${conditions.join(' AND ')} ORDER BY sm.created_at DESC LIMIT 500`,
    params
  );
  res.json(rows);
});

// ---------------- FINANCIAL REPORTS ---------------- (admin/manager only -- profit visibility restricted)

router.get('/financial/summary', authorize('admin', 'manager'), async (req, res) => {
  const { from, to } = req.query;
  const params = []; const conditions = [`s.status = 'completed'`];
  if (from) { params.push(from); conditions.push(`s.sale_date >= $${params.length}`); }
  if (to) { params.push(to); conditions.push(`s.sale_date <= $${params.length}`); }

  const revenueRes = await query(`SELECT COALESCE(SUM(total),0) AS revenue FROM sales s WHERE ${conditions.join(' AND ')}`, params);
  const cogsRes = await query(`
    SELECT COALESCE(SUM(si.qty * p.purchase_price),0) AS cogs
    FROM sale_items si JOIN sales s ON s.id = si.sale_id JOIN products p ON p.id = si.product_id
    WHERE ${conditions.join(' AND ')}`, params);
  const expenseParams = []; const expenseConditions = ['1=1'];
  if (from) { expenseParams.push(from); expenseConditions.push(`expense_date >= $${expenseParams.length}`); }
  if (to) { expenseParams.push(to); expenseConditions.push(`expense_date <= $${expenseParams.length}`); }
  const expensesRes = await query(`SELECT COALESCE(SUM(amount),0) AS total FROM expenses WHERE ${expenseConditions.join(' AND ')}`, expenseParams);

  const revenue = Number(revenueRes.rows[0].revenue);
  const cogs = Number(cogsRes.rows[0].cogs);
  const grossProfit = revenue - cogs;
  const expenses = Number(expensesRes.rows[0].total);
  const netProfit = grossProfit - expenses;

  res.json({ revenue, cogs, gross_profit: grossProfit, expenses, net_profit: netProfit });
});

// GET /api/reports/financial/cash-flow?from=&to=
router.get('/financial/cash-flow', authorize('admin', 'manager'), async (req, res) => {
  const { from, to } = req.query;
  const params = []; const conditions = ['1=1'];
  if (from) { params.push(from); conditions.push(`created_at >= $${params.length}`); }
  if (to) { params.push(to); conditions.push(`created_at <= $${params.length}`); }
  const { rows } = await query(
    `SELECT txn_type, SUM(amount) AS total FROM cash_transactions WHERE ${conditions.join(' AND ')} GROUP BY txn_type`,
    params
  );
  res.json(rows);
});

// ---------------- CREDIT REPORTS ----------------

router.get('/credit/outstanding', async (_req, res) => {
  const { rows } = await query(`
    SELECT c.id, c.name, c.phone, c.current_balance, c.credit_limit
    FROM customers c WHERE c.current_balance > 0 ORDER BY c.current_balance DESC`);
  res.json(rows);
});

router.get('/credit/overdue', async (req, res) => {
  const days = Number(req.query.days || 30);
  const { rows } = await query(`
    SELECT s.id, s.invoice_no, c.name AS customer_name, s.total, s.paid_amount,
           (s.total - s.paid_amount) AS due, s.sale_date,
           EXTRACT(DAY FROM now() - s.sale_date)::int AS age_days
    FROM sales s JOIN customers c ON c.id = s.customer_id
    WHERE s.credit_amount > 0 AND s.status = 'completed' AND (s.total - s.paid_amount) > 0
      AND EXTRACT(DAY FROM now() - s.sale_date) > $1
    ORDER BY age_days DESC`, [days]);
  res.json(rows);
});

router.get('/credit/aging', async (_req, res) => {
  const { rows } = await query(`
    SELECT c.id, c.name,
      COALESCE(SUM(CASE WHEN age <= 30 THEN due ELSE 0 END),0) AS b_0_30,
      COALESCE(SUM(CASE WHEN age > 30 AND age <= 60 THEN due ELSE 0 END),0) AS b_31_60,
      COALESCE(SUM(CASE WHEN age > 60 AND age <= 90 THEN due ELSE 0 END),0) AS b_61_90,
      COALESCE(SUM(CASE WHEN age > 90 THEN due ELSE 0 END),0) AS b_90_plus,
      COALESCE(SUM(due),0) AS total
    FROM (
      SELECT s.customer_id, (s.total - s.paid_amount) AS due,
             EXTRACT(DAY FROM now() - s.sale_date)::int AS age
      FROM sales s WHERE s.credit_amount > 0 AND s.status = 'completed' AND (s.total - s.paid_amount) > 0
    ) x
    JOIN customers c ON c.id = x.customer_id
    GROUP BY c.id, c.name ORDER BY total DESC`);
  res.json(rows);
});

router.get('/credit/loan-installments', async (req, res) => {
  const { status } = req.query;
  const params = []; let where = '1=1';
  if (status) { params.push(status); where = `li.status = $${params.length}`; }
  const { rows } = await query(`
    SELECT li.*, l.loan_no, c.name AS customer_name
    FROM loan_installments li JOIN loans l ON l.id = li.loan_id JOIN customers c ON c.id = l.customer_id
    WHERE ${where} ORDER BY li.due_date`, params);
  res.json(rows);
});

// ---------------- SUPPLIER REPORTS ----------------

router.get('/suppliers/payable', async (_req, res) => {
  const { rows } = await query(`
    SELECT s.id, s.name, COALESCE(SUM(p.due_amount),0) AS total_payable
    FROM suppliers s LEFT JOIN purchases p ON p.supplier_id = s.id
    GROUP BY s.id, s.name HAVING COALESCE(SUM(p.due_amount),0) > 0 ORDER BY total_payable DESC`);
  res.json(rows);
});

router.get('/suppliers/purchases', async (req, res) => {
  const { from, to } = req.query;
  const params = []; const conditions = ['1=1'];
  if (from) { params.push(from); conditions.push(`purchase_date >= $${params.length}`); }
  if (to) { params.push(to); conditions.push(`purchase_date <= $${params.length}`); }
  const { rows } = await query(`
    SELECT s.id, s.name, COUNT(p.id)::int AS purchases, COALESCE(SUM(p.total),0) AS total
    FROM purchases p JOIN suppliers s ON s.id = p.supplier_id
    WHERE ${conditions.join(' AND ')}
    GROUP BY s.id, s.name ORDER BY total DESC`, params);
  res.json(rows);
});

export default router;
