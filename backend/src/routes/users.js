import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { logAudit } from '../audit.js';

const router = Router();
router.use(authenticate);

// GET /api/users -- admin/manager can see the staff list
router.get('/', authorize('admin', 'manager'), async (_req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.name, u.email, u.is_active, u.created_at, r.name AS role
     FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.name`
  );
  res.json(rows);
});

// GET /api/users/roles -- list available roles
router.get('/roles', authorize('admin', 'manager'), async (_req, res) => {
  const { rows } = await query('SELECT * FROM roles ORDER BY id');
  res.json(rows);
});

// POST /api/users -- admin only: create a staff account
router.post('/', authorize('admin'), async (req, res) => {
  const { name, email, password, role = 'cashier' } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: 'Missing fields' });

  const roleRes = await query('SELECT id FROM roles WHERE name = $1', [role]);
  if (!roleRes.rows[0]) return res.status(400).json({ error: 'Invalid role' });

  const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
  if (existing.rows[0]) return res.status(409).json({ error: 'Email already registered' });

  const hash = await bcrypt.hash(password, 10);
  const { rows } = await query(
    `INSERT INTO users (name, email, password_hash, role_id) VALUES ($1,$2,$3,$4)
     RETURNING id, name, email`,
    [name, email, hash, roleRes.rows[0].id]
  );
  await logAudit({ userId: req.user.id, action: 'user.create', entityTable: 'users', entityId: rows[0].id, newValue: { name, email, role } });
  res.status(201).json(rows[0]);
});

// PUT /api/users/:id -- admin only: change role, active status, or reset password
router.put('/:id', authorize('admin'), async (req, res) => {
  const { name, role, is_active, password } = req.body;
  const before = await query('SELECT u.*, r.name AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1', [req.params.id]);
  if (!before.rows[0]) return res.status(404).json({ error: 'User not found' });

  const updates = [];
  const params = [];
  if (name !== undefined) { params.push(name); updates.push(`name = $${params.length}`); }
  if (is_active !== undefined) { params.push(is_active); updates.push(`is_active = $${params.length}`); }
  if (role !== undefined) {
    const roleRes = await query('SELECT id FROM roles WHERE name = $1', [role]);
    if (!roleRes.rows[0]) return res.status(400).json({ error: 'Invalid role' });
    params.push(roleRes.rows[0].id); updates.push(`role_id = $${params.length}`);
  }
  if (password) {
    const hash = await bcrypt.hash(password, 10);
    params.push(hash); updates.push(`password_hash = $${params.length}`);
  }
  if (!updates.length) return res.status(400).json({ error: 'No fields to update' });

  params.push(req.params.id);
  const { rows } = await query(
    `UPDATE users SET ${updates.join(', ')} WHERE id = $${params.length} RETURNING id, name, email, is_active`,
    params
  );
  await logAudit({
    userId: req.user.id, action: 'user.update', entityTable: 'users', entityId: req.params.id,
    oldValue: { name: before.rows[0].name, role: before.rows[0].role, is_active: before.rows[0].is_active },
    newValue: { name, role, is_active },
  });
  res.json(rows[0]);
});

export default router;
