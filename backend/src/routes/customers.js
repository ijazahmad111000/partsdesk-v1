import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { authenticate } from '../middleware/auth.js';
import { recordCashMovement } from '../audit.js';

const router = Router();
router.use(authenticate);

// GET /api/customers?search=
router.get('/', async (req, res) => {
  const { search } = req.query;
  const params = [];
  let where = '';
  if (search) {
    params.push(`%${search}%`);
    where = `WHERE c.name ILIKE $1 OR c.phone ILIKE $1`;
  }
  const { rows } = await query(
    `SELECT c.* FROM customers c ${where} ORDER BY c.name LIMIT 200`,
    params
  );
  res.json(rows);
});

// GET /api/customers/:id  (profile + vehicles + balance summary)
router.get('/:id', async (req, res) => {
  const { rows } = await query('SELECT * FROM customers WHERE id = $1', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Customer not found' });

  const vehicles = await query('SELECT * FROM customer_vehicles WHERE customer_id = $1', [req.params.id]);
  res.json({ ...rows[0], vehicles: vehicles.rows, available_credit: Number(rows[0].credit_limit) - Number(rows[0].current_balance) });
});

// GET /api/customers/:id/ledger
router.get('/:id/ledger', async (req, res) => {
  const { rows } = await query(
    `SELECT * FROM customer_transactions WHERE customer_id = $1 ORDER BY txn_date, id`,
    [req.params.id]
  );
  res.json(rows);
});

// GET /api/customers/reports/aging  -- 0-30/31-60/61-90/90+ buckets based on unpaid credit sales
router.get('/reports/aging', async (_req, res) => {
  const { rows } = await query(`
    SELECT
      c.id, c.name,
      COALESCE(SUM(CASE WHEN age <= 30 THEN due ELSE 0 END), 0) AS bucket_0_30,
      COALESCE(SUM(CASE WHEN age BETWEEN 31 AND 60 THEN due ELSE 0 END), 0) AS bucket_31_60,
      COALESCE(SUM(CASE WHEN age BETWEEN 61 AND 90 THEN due ELSE 0 END), 0) AS bucket_61_90,
      COALESCE(SUM(CASE WHEN age > 90 THEN due ELSE 0 END), 0) AS bucket_90_plus,
      COALESCE(SUM(due), 0) AS total_due
    FROM (
      SELECT s.customer_id,
             (s.total - s.paid_amount) AS due,
             EXTRACT(DAY FROM now() - s.sale_date)::int AS age
      FROM sales s
      WHERE s.credit_amount > 0 AND s.status = 'completed' AND (s.total - s.paid_amount) > 0
    ) x
    JOIN customers c ON c.id = x.customer_id
    GROUP BY c.id, c.name
    ORDER BY total_due DESC
  `);
  res.json(rows);
});

// POST /api/customers
router.post('/', async (req, res) => {
  const { name, phone, address, cnic, credit_limit = 0, opening_balance = 0, notes, vehicles = [] } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });

  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO customers (name, phone, address, cnic, credit_limit, opening_balance, current_balance, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$6,$7) RETURNING *`,
      [name, phone || null, address || null, cnic || null, credit_limit, opening_balance, notes || null]
    );
    const customer = rows[0];

    if (Number(opening_balance) !== 0) {
      await client.query(
        `INSERT INTO customer_transactions (customer_id, description, debit, balance_after, created_by)
         VALUES ($1,'Opening balance',$2,$2,$3)`,
        [customer.id, opening_balance, req.user.id]
      );
    }
    for (const v of vehicles) {
      await client.query(
        `INSERT INTO customer_vehicles (customer_id, make, model, year, registration_no)
         VALUES ($1,$2,$3,$4,$5)`,
        [customer.id, v.make || null, v.model || null, v.year || null, v.registration_no || null]
      );
    }
    return customer;
  });
  res.status(201).json(result);
});

// PUT /api/customers/:id
router.put('/:id', async (req, res) => {
  const fields = ['name', 'phone', 'address', 'cnic', 'credit_limit', 'notes', 'is_active'];
  const updates = [];
  const params = [];
  for (const f of fields) {
    if (req.body[f] !== undefined) {
      params.push(req.body[f]);
      updates.push(`${f} = $${params.length}`);
    }
  }
  if (!updates.length) return res.status(400).json({ error: 'No fields to update' });
  params.push(req.params.id);
  const { rows } = await query(
    `UPDATE customers SET ${updates.join(', ')} WHERE id = $${params.length} RETURNING *`,
    params
  );
  if (!rows[0]) return res.status(404).json({ error: 'Customer not found' });
  res.json(rows[0]);
});

// POST /api/customers/:id/vehicles
router.post('/:id/vehicles', async (req, res) => {
  const { make, model, year, registration_no } = req.body;
  const { rows } = await query(
    `INSERT INTO customer_vehicles (customer_id, make, model, year, registration_no)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [req.params.id, make || null, model || null, year || null, registration_no || null]
  );
  res.status(201).json(rows[0]);
});

// POST /api/customers/:id/payments  -- record a payment against outstanding balance
router.post('/:id/payments', async (req, res) => {
  const { amount, method = 'cash', note } = req.body;
  if (!amount || Number(amount) <= 0) return res.status(400).json({ error: 'amount must be > 0' });

  const result = await withTransaction(async (client) => {
    const cust = await client.query('SELECT * FROM customers WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!cust.rows[0]) throw { status: 404, message: 'Customer not found' };

    const newBalance = Number(cust.rows[0].current_balance) - Number(amount);
    await client.query('UPDATE customers SET current_balance = $1 WHERE id = $2', [newBalance, req.params.id]);

    const txn = await client.query(
      `INSERT INTO customer_transactions (customer_id, description, credit, balance_after, created_by)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [req.params.id, note || 'Payment received', amount, newBalance, req.user.id]
    );

    await client.query(
      `INSERT INTO sale_payments (customer_id, amount, method, note, created_by) VALUES ($1,$2,$3,$4,$5)`,
      [req.params.id, amount, method, note || null, req.user.id]
    );

    if (method === 'cash') {
      await recordCashMovement(client, {
        txnType: 'credit_payment', amount: Number(amount), referenceTable: 'customers', referenceId: req.params.id,
        note: note || 'Customer credit payment',
      });
    }

    // apply payment to oldest unpaid invoices first (FIFO)
    let remaining = Number(amount);
    const openInvoices = await client.query(
      `SELECT id, total, paid_amount FROM sales
       WHERE customer_id = $1 AND credit_amount > 0 AND (total - paid_amount) > 0
       ORDER BY sale_date ASC FOR UPDATE`,
      [req.params.id]
    );
    for (const inv of openInvoices.rows) {
      if (remaining <= 0) break;
      const due = Number(inv.total) - Number(inv.paid_amount);
      const applied = Math.min(due, remaining);
      await client.query('UPDATE sales SET paid_amount = paid_amount + $1 WHERE id = $2', [applied, inv.id]);
      remaining -= applied;
    }

    return { customer: { ...cust.rows[0], current_balance: newBalance }, transaction: txn.rows[0] };
  });
  res.status(201).json(result);
});

export default router;
