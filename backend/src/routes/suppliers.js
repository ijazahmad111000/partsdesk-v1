import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { authenticate } from '../middleware/auth.js';
import { recordCashMovement } from '../audit.js';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const { search } = req.query;
  const params = [];
  let where = '';
  if (search) { params.push(`%${search}%`); where = 'WHERE name ILIKE $1'; }
  const { rows } = await query(`SELECT * FROM suppliers ${where} ORDER BY name`, params);
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const { rows } = await query('SELECT * FROM suppliers WHERE id = $1', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: 'Supplier not found' });
  res.json(rows[0]);
});

router.get('/:id/ledger', async (req, res) => {
  const { rows } = await query(
    'SELECT * FROM supplier_transactions WHERE supplier_id = $1 ORDER BY txn_date, id',
    [req.params.id]
  );
  res.json(rows);
});

router.post('/', async (req, res) => {
  const { name, phone, address, opening_balance = 0 } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });
  const { rows } = await query(
    `INSERT INTO suppliers (name, phone, address, opening_balance) VALUES ($1,$2,$3,$4) RETURNING *`,
    [name, phone || null, address || null, opening_balance]
  );
  res.status(201).json(rows[0]);
});

router.put('/:id', async (req, res) => {
  const fields = ['name', 'phone', 'address', 'is_active'];
  const updates = []; const params = [];
  for (const f of fields) if (req.body[f] !== undefined) { params.push(req.body[f]); updates.push(`${f} = $${params.length}`); }
  if (!updates.length) return res.status(400).json({ error: 'No fields to update' });
  params.push(req.params.id);
  const { rows } = await query(`UPDATE suppliers SET ${updates.join(', ')} WHERE id = $${params.length} RETURNING *`, params);
  if (!rows[0]) return res.status(404).json({ error: 'Supplier not found' });
  res.json(rows[0]);
});

// POST /api/suppliers/:id/payments
router.post('/:id/payments', async (req, res) => {
  const { amount, method = 'cash', note } = req.body;
  if (!amount || Number(amount) <= 0) return res.status(400).json({ error: 'amount must be > 0' });

  const result = await withTransaction(async (client) => {
    const supRes = await client.query('SELECT id FROM suppliers WHERE id = $1', [req.params.id]);
    if (!supRes.rows[0]) throw { status: 404, message: 'Supplier not found' };

    const lastTxn = await client.query(
      `SELECT balance_after FROM supplier_transactions WHERE supplier_id = $1 ORDER BY id DESC LIMIT 1`,
      [req.params.id]
    );
    const currentBalance = lastTxn.rows[0]?.balance_after || 0;
    const newBalance = Number(currentBalance) - Number(amount);

    const txn = await client.query(
      `INSERT INTO supplier_transactions (supplier_id, description, credit, balance_after, created_by)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [req.params.id, note || 'Payment made', amount, newBalance, req.user.id]
    );

    await client.query(
      `INSERT INTO purchase_payments (supplier_id, amount, method, created_by) VALUES ($1,$2,$3,$4)`,
      [req.params.id, amount, method, req.user.id]
    );

    if (method === 'cash') {
      await recordCashMovement(client, {
        txnType: 'supplier_payment', amount: -Number(amount), referenceTable: 'suppliers', referenceId: req.params.id,
        note: note || 'Supplier payment',
      });
    }

    let remaining = Number(amount);
    const openPurchases = await client.query(
      `SELECT id, total, paid_amount FROM purchases WHERE supplier_id = $1 AND (total - paid_amount) > 0 ORDER BY purchase_date ASC FOR UPDATE`,
      [req.params.id]
    );
    for (const p of openPurchases.rows) {
      if (remaining <= 0) break;
      const due = Number(p.total) - Number(p.paid_amount);
      const applied = Math.min(due, remaining);
      await client.query('UPDATE purchases SET paid_amount = paid_amount + $1, due_amount = due_amount - $1 WHERE id = $2', [applied, p.id]);
      remaining -= applied;
    }

    return txn.rows[0];
  });
  res.status(201).json(result);
});

export default router;
