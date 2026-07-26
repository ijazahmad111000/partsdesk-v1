import { Router } from 'express';
import { query } from '../db.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();
router.use(authenticate, authorize('admin', 'manager'));

// GET /api/audit-logs?entity_table=&user_id=&page=&limit=
router.get('/', async (req, res) => {
  const { entity_table, user_id, page = 1, limit = 100 } = req.query;
  const conditions = ['1=1'];
  const params = [];
  if (entity_table) { params.push(entity_table); conditions.push(`a.entity_table = $${params.length}`); }
  if (user_id) { params.push(user_id); conditions.push(`a.user_id = $${params.length}`); }

  const offset = (Number(page) - 1) * Number(limit);
  params.push(Number(limit), offset);

  const { rows } = await query(
    `SELECT a.*, u.name AS user_name FROM audit_logs a
     LEFT JOIN users u ON u.id = a.user_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY a.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  res.json(rows);
});

export default router;
