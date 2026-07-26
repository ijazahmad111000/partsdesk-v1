import { Router } from 'express';
import { query } from '../db.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

// GET /api/dashboard/summary
router.get('/summary', async (_req, res) => {
  const [todaySales, todayProfit, outstandingCredit, totalStock, totalCustomers, totalSuppliers, lowStock] = await Promise.all([
    query(`SELECT COALESCE(SUM(total),0) AS total FROM sales WHERE sale_date::date = CURRENT_DATE AND status = 'completed'`),
    query(`
      SELECT COALESCE(SUM((si.unit_price - p.purchase_price) * si.qty),0) AS profit
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id
      JOIN products p ON p.id = si.product_id
      WHERE s.sale_date::date = CURRENT_DATE AND s.status = 'completed'
    `),
    query(`SELECT COALESCE(SUM(current_balance),0) AS total FROM customers WHERE current_balance > 0`),
    query(`SELECT COALESCE(SUM(current_stock),0) AS total FROM products WHERE is_active = TRUE`),
    query(`SELECT COUNT(*)::int AS total FROM customers WHERE is_active = TRUE`),
    query(`SELECT COUNT(*)::int AS total FROM suppliers WHERE is_active = TRUE`),
    query(`SELECT COUNT(*)::int AS total FROM products WHERE current_stock <= minimum_stock AND is_active = TRUE`),
  ]);

  res.json({
    today_sales: Number(todaySales.rows[0].total),
    today_profit: Number(todayProfit.rows[0].profit),
    outstanding_credit: Number(outstandingCredit.rows[0].total),
    total_stock: Number(totalStock.rows[0].total),
    total_customers: totalCustomers.rows[0].total,
    total_suppliers: totalSuppliers.rows[0].total,
    low_stock_count: lowStock.rows[0].total,
  });
});

// GET /api/dashboard/sales-trend?days=30
router.get('/sales-trend', async (req, res) => {
  const days = Number(req.query.days || 30);
  const { rows } = await query(
    `SELECT sale_date::date AS date, COALESCE(SUM(total),0) AS total
     FROM sales
     WHERE sale_date >= CURRENT_DATE - $1::int AND status = 'completed'
     GROUP BY sale_date::date ORDER BY date`,
    [days]
  );
  res.json(rows);
});

// GET /api/dashboard/top-products?limit=10
router.get('/top-products', async (req, res) => {
  const limit = Number(req.query.limit || 10);
  const { rows } = await query(
    `SELECT p.id, p.name, p.sku, SUM(si.qty) AS qty_sold, SUM(si.line_total) AS revenue
     FROM sale_items si
     JOIN products p ON p.id = si.product_id
     JOIN sales s ON s.id = si.sale_id
     WHERE s.status = 'completed'
     GROUP BY p.id, p.name, p.sku
     ORDER BY qty_sold DESC LIMIT $1`,
    [limit]
  );
  res.json(rows);
});

// GET /api/dashboard/low-stock
router.get('/low-stock', async (_req, res) => {
  const { rows } = await query(
    `SELECT * FROM products WHERE current_stock <= minimum_stock AND is_active = TRUE ORDER BY current_stock ASC`
  );
  res.json(rows);
});

export default router;
