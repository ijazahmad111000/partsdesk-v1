import { Router } from 'express';
import { query } from '../db.js';
import { authenticate } from '../middleware/auth.js';
import { recordCashMovement } from '../audit.js';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const { from, to } = req.query;
  const conditions = ['1=1']; const params = [];
  if (from) { params.push(from); conditions.push(`e.expense_date >= $${params.length}`); }
  if (to) { params.push(to); conditions.push(`e.expense_date <= $${params.length}`); }
  const { rows } = await query(
    `SELECT e.*, c.name AS category_name FROM expenses e
     LEFT JOIN expense_categories c ON c.id = e.category_id
     WHERE ${conditions.join(' AND ')} ORDER BY e.expense_date DESC`,
    params
  );
  res.json(rows);
});

router.post('/', async (req, res) => {
  const { category_id, amount, description, paid_from = 'cash', expense_date } = req.body;
  if (!amount) return res.status(400).json({ error: 'amount required' });
  const { rows } = await query(
    `INSERT INTO expenses (category_id, amount, description, paid_from, expense_date, created_by)
     VALUES ($1,$2,$3,$4,COALESCE($5, CURRENT_DATE),$6) RETURNING *`,
    [category_id || null, amount, description || null, paid_from, expense_date || null, req.user.id]
  );

  if (paid_from === 'cash') {
    await recordCashMovement({ query }, {
      txnType: 'expense', amount: -Number(amount), referenceTable: 'expenses', referenceId: rows[0].id,
      note: description || 'Expense',
    });
  }

  res.status(201).json(rows[0]);
});

router.get('/categories', async (_req, res) => {
  const { rows } = await query('SELECT * FROM expense_categories ORDER BY name');
  res.json(rows);
});

router.post('/categories', async (req, res) => {
  const { rows } = await query('INSERT INTO expense_categories (name) VALUES ($1) RETURNING *', [req.body.name]);
  res.status(201).json(rows[0]);
});

export default router;
