import { Router } from 'express';
import { query } from '../db.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { logAudit } from '../audit.js';

const router = Router();
router.use(authenticate);

// GET /api/settings  -- everyone can read (needed for invoice printing, currency display etc.)
router.get('/', async (_req, res) => {
  const { rows } = await query('SELECT key, value FROM settings ORDER BY key');
  const settings = {};
  rows.forEach((r) => { settings[r.key] = r.value; });
  res.json(settings);
});

// PUT /api/settings  -- admin only. body: { key: value, ... }
router.put('/', authorize('admin'), async (req, res) => {
  const entries = Object.entries(req.body || {});
  if (!entries.length) return res.status(400).json({ error: 'No settings provided' });

  for (const [key, value] of entries) {
    const before = await query('SELECT value FROM settings WHERE key = $1', [key]);
    await query(
      `INSERT INTO settings (key, value) VALUES ($1,$2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [key, String(value)]
    );
    await logAudit({
      userId: req.user.id,
      action: 'settings.update',
      entityTable: 'settings',
      entityId: null,
      oldValue: { [key]: before.rows[0]?.value ?? null },
      newValue: { [key]: value },
    });
  }

  const { rows } = await query('SELECT key, value FROM settings ORDER BY key');
  const settings = {};
  rows.forEach((r) => { settings[r.key] = r.value; });
  res.json(settings);
});

export default router;
