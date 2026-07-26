import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

async function computeExpected(client, registerId) {
  const reg = await client.query('SELECT * FROM cash_registers WHERE id = $1', [registerId]);
  const register = reg.rows[0];
  if (!register) return null;
  const txns = await client.query(
    'SELECT COALESCE(SUM(amount),0) AS net FROM cash_transactions WHERE register_id = $1',
    [registerId]
  );
  return Number(register.opening_cash) + Number(txns.rows[0].net);
}

// GET /api/cash-registers/current -- the currently open register (if any)
router.get('/current', async (_req, res) => {
  const { rows } = await query(
    `SELECT cr.*, u.name AS opened_by_name FROM cash_registers cr
     LEFT JOIN users u ON u.id = cr.opened_by
     WHERE cr.status = 'open' ORDER BY cr.opened_at DESC LIMIT 1`
  );
  if (!rows[0]) return res.json(null);
  const txnSum = await query('SELECT COALESCE(SUM(amount),0) AS net FROM cash_transactions WHERE register_id = $1', [rows[0].id]);
  const expected = Number(rows[0].opening_cash) + Number(txnSum.rows[0].net);
  const txns = await query(
    `SELECT * FROM cash_transactions WHERE register_id = $1 ORDER BY created_at DESC`,
    [rows[0].id]
  );
  res.json({ ...rows[0], expected_cash_now: expected, transactions: txns.rows });
});

// GET /api/cash-registers -- history of registers
router.get('/', async (_req, res) => {
  const { rows } = await query(
    `SELECT cr.*, u1.name AS opened_by_name, u2.name AS closed_by_name FROM cash_registers cr
     LEFT JOIN users u1 ON u1.id = cr.opened_by
     LEFT JOIN users u2 ON u2.id = cr.closed_by
     ORDER BY cr.opened_at DESC LIMIT 100`
  );
  res.json(rows);
});

// POST /api/cash-registers/open  { opening_cash }
router.post('/open', async (req, res) => {
  const existing = await query(`SELECT id FROM cash_registers WHERE status = 'open'`);
  if (existing.rows[0]) return res.status(409).json({ error: 'A register is already open' });

  const { opening_cash = 0 } = req.body;
  const { rows } = await query(
    `INSERT INTO cash_registers (opened_by, opening_cash) VALUES ($1,$2) RETURNING *`,
    [req.user.id, opening_cash]
  );
  res.status(201).json(rows[0]);
});

// POST /api/cash-registers/:id/transactions  { txn_type, amount, note }
// amount should be +ve for cash in (e.g. cash sale, credit payment) and -ve for cash out (expense, supplier payment)
router.post('/:id/transactions', async (req, res) => {
  const { txn_type, amount, note } = req.body;
  if (!txn_type || amount === undefined) return res.status(400).json({ error: 'txn_type and amount are required' });

  const reg = await query('SELECT * FROM cash_registers WHERE id = $1', [req.params.id]);
  if (!reg.rows[0] || reg.rows[0].status !== 'open') return res.status(400).json({ error: 'Register is not open' });

  const { rows } = await query(
    `INSERT INTO cash_transactions (register_id, txn_type, amount, note) VALUES ($1,$2,$3,$4) RETURNING *`,
    [req.params.id, txn_type, amount, note || null]
  );
  res.status(201).json(rows[0]);
});

// POST /api/cash-registers/:id/close  { actual_cash }
router.post('/:id/close', async (req, res) => {
  const { actual_cash } = req.body;
  if (actual_cash === undefined) return res.status(400).json({ error: 'actual_cash is required' });

  try {
    const result = await withTransaction(async (client) => {
      const reg = await client.query('SELECT * FROM cash_registers WHERE id = $1 FOR UPDATE', [req.params.id]);
      if (!reg.rows[0]) throw { status: 404, message: 'Register not found' };
      if (reg.rows[0].status !== 'open') throw { status: 400, message: 'Register already closed' };

      const expected = await computeExpected(client, req.params.id);
      const difference = Number(actual_cash) - expected;

      const { rows } = await client.query(
        `UPDATE cash_registers SET closed_by = $1, expected_cash = $2, actual_cash = $3, difference = $4,
         closed_at = now(), status = 'closed' WHERE id = $5 RETURNING *`,
        [req.user.id, expected, actual_cash, difference, req.params.id]
      );
      return rows[0];
    });
    res.json(result);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

export default router;
