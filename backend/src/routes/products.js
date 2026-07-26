import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { logAudit } from '../audit.js';

const router = Router();
router.use(authenticate);

// GET /api/products?search=&low_stock=true&category_id=
router.get('/', async (req, res) => {
  const { search, low_stock, category_id, page = 1, limit = 50 } = req.query;
  const conditions = ['p.is_active = TRUE'];
  const params = [];

  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(p.name ILIKE $${params.length} OR p.sku ILIKE $${params.length} OR p.barcode ILIKE $${params.length} OR p.part_number ILIKE $${params.length})`);
  }
  if (category_id) {
    params.push(category_id);
    conditions.push(`p.category_id = $${params.length}`);
  }
  if (low_stock === 'true') {
    conditions.push(`p.current_stock <= p.minimum_stock`);
  }

  const offset = (Number(page) - 1) * Number(limit);
  params.push(Number(limit), offset);

  const sql = `
    SELECT p.*, b.name AS brand_name, c.name AS category_name
    FROM products p
    LEFT JOIN brands b ON b.id = p.brand_id
    LEFT JOIN product_categories c ON c.id = p.category_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY p.name
    LIMIT $${params.length - 1} OFFSET $${params.length}
  `;
  const { rows } = await query(sql, params);
  res.json(rows);
});

// GET /api/products/:id
router.get('/:id', async (req, res) => {
  const { rows } = await query(
    `SELECT p.*, b.name AS brand_name, c.name AS category_name
     FROM products p
     LEFT JOIN brands b ON b.id = p.brand_id
     LEFT JOIN product_categories c ON c.id = p.category_id
     WHERE p.id = $1`,
    [req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'Product not found' });

  const compat = await query(
    `SELECT pvc.*, vm.name AS model_name, mk.name AS make_name
     FROM product_vehicle_compatibility pvc
     JOIN vehicle_models vm ON vm.id = pvc.model_id
     JOIN vehicle_makes mk ON mk.id = vm.make_id
     WHERE pvc.product_id = $1`,
    [req.params.id]
  );
  res.json({ ...rows[0], compatibility: compat.rows });
});

// GET /api/products/:id/stock-history
router.get('/:id/stock-history', async (req, res) => {
  const { rows } = await query(
    `SELECT * FROM stock_movements WHERE product_id = $1 ORDER BY created_at DESC LIMIT 200`,
    [req.params.id]
  );
  res.json(rows);
});

// POST /api/products
router.post('/', async (req, res) => {
  const {
    sku, barcode, name, category_id, brand_id, part_number,
    purchase_price = 0, selling_price = 0, wholesale_price,
    current_stock = 0, minimum_stock = 0, warehouse_location,
    default_supplier_id, warranty_days = 0,
  } = req.body;

  if (!sku || !name) return res.status(400).json({ error: 'sku and name are required' });

  try {
    const result = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO products
          (sku, barcode, name, category_id, brand_id, part_number, purchase_price,
           selling_price, wholesale_price, current_stock, minimum_stock,
           warehouse_location, default_supplier_id, warranty_days)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         RETURNING *`,
        [sku, barcode || null, name, category_id || null, brand_id || null, part_number || null,
         purchase_price, selling_price, wholesale_price || null, current_stock, minimum_stock,
         warehouse_location || null, default_supplier_id || null, warranty_days]
      );
      const product = rows[0];

      if (Number(current_stock) > 0) {
        await client.query(
          `INSERT INTO stock_movements (product_id, change_qty, balance_after, movement_type, note, created_by)
           VALUES ($1,$2,$3,'adjustment','Opening stock',$4)`,
          [product.id, current_stock, current_stock, req.user.id]
        );
      }
      return product;
    });
    res.status(201).json(result);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'SKU or barcode already exists' });
    throw err;
  }
});

// PUT /api/products/:id  (admin/manager only -- includes pricing, which cashiers must not alter)
router.put('/:id', authorize('admin', 'manager'), async (req, res) => {
  const fields = [
    'sku', 'barcode', 'name', 'category_id', 'brand_id', 'part_number',
    'purchase_price', 'selling_price', 'wholesale_price', 'minimum_stock',
    'warehouse_location', 'default_supplier_id', 'warranty_days', 'is_active',
  ];
  const before = await query('SELECT * FROM products WHERE id = $1', [req.params.id]);
  if (!before.rows[0]) return res.status(404).json({ error: 'Product not found' });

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
    `UPDATE products SET ${updates.join(', ')}, updated_at = now() WHERE id = $${params.length} RETURNING *`,
    params
  );

  if (req.body.selling_price !== undefined && Number(req.body.selling_price) !== Number(before.rows[0].selling_price)) {
    await logAudit({
      userId: req.user.id, action: 'product.price_change', entityTable: 'products', entityId: req.params.id,
      oldValue: { selling_price: before.rows[0].selling_price }, newValue: { selling_price: req.body.selling_price },
    });
  }
  res.json(rows[0]);
});

// POST /api/products/:id/adjust-stock  { change_qty, note }
router.post('/:id/adjust-stock', authorize('admin', 'manager', 'storekeeper'), async (req, res) => {
  const { change_qty, note } = req.body;
  if (change_qty === undefined || Number(change_qty) === 0) {
    return res.status(400).json({ error: 'change_qty (non-zero) required' });
  }

  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE products SET current_stock = current_stock + $1, updated_at = now()
       WHERE id = $2 RETURNING *`,
      [change_qty, req.params.id]
    );
    if (!rows[0]) throw { status: 404, message: 'Product not found' };

    await client.query(
      `INSERT INTO stock_movements (product_id, change_qty, balance_after, movement_type, note, created_by)
       VALUES ($1,$2,$3,'adjustment',$4,$5)`,
      [req.params.id, change_qty, rows[0].current_stock, note || null, req.user.id]
    );
    return rows[0];
  }).catch((e) => { if (e.status) throw e; throw e; });

  res.json(result);
});

// DELETE /api/products/:id  (soft delete, admin/manager only)
router.delete('/:id', authorize('admin', 'manager'), async (req, res) => {
  const { rows } = await query(
    `UPDATE products SET is_active = FALSE WHERE id = $1 RETURNING id`,
    [req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'Product not found' });
  res.status(204).send();
});

// ---- Categories & Brands (lightweight CRUD) ----
router.get('/meta/categories', async (_req, res) => {
  const { rows } = await query('SELECT * FROM product_categories ORDER BY name');
  res.json(rows);
});
router.post('/meta/categories', async (req, res) => {
  const { rows } = await query(
    'INSERT INTO product_categories (name) VALUES ($1) RETURNING *',
    [req.body.name]
  );
  res.status(201).json(rows[0]);
});
router.get('/meta/brands', async (_req, res) => {
  const { rows } = await query('SELECT * FROM brands ORDER BY name');
  res.json(rows);
});
router.post('/meta/brands', async (req, res) => {
  const { rows } = await query('INSERT INTO brands (name) VALUES ($1) RETURNING *', [req.body.name]);
  res.status(201).json(rows[0]);
});

// ---- Vehicle makes / models (for compatibility search: Make -> Model -> Year -> Part) ----
router.get('/meta/vehicle-makes', async (_req, res) => {
  const { rows } = await query('SELECT * FROM vehicle_makes ORDER BY name');
  res.json(rows);
});
router.post('/meta/vehicle-makes', async (req, res) => {
  const { rows } = await query('INSERT INTO vehicle_makes (name) VALUES ($1) RETURNING *', [req.body.name]);
  res.status(201).json(rows[0]);
});
router.get('/meta/vehicle-models', async (req, res) => {
  const { make_id } = req.query;
  const params = []; let where = '1=1';
  if (make_id) { params.push(make_id); where = `make_id = $${params.length}`; }
  const { rows } = await query(`SELECT * FROM vehicle_models WHERE ${where} ORDER BY name`, params);
  res.json(rows);
});
router.post('/meta/vehicle-models', async (req, res) => {
  const { make_id, name } = req.body;
  if (!make_id || !name) return res.status(400).json({ error: 'make_id and name are required' });
  const { rows } = await query('INSERT INTO vehicle_models (make_id, name) VALUES ($1,$2) RETURNING *', [make_id, name]);
  res.status(201).json(rows[0]);
});

// GET /api/products/meta/compatible?model_id=&year= -- "Toyota -> Corolla -> 2020 -> parts" search
router.get('/meta/compatible', async (req, res) => {
  const { model_id, year } = req.query;
  if (!model_id) return res.status(400).json({ error: 'model_id is required' });
  const params = [model_id]; let yearClause = '';
  if (year) { params.push(year); yearClause = `AND (pvc.year_from IS NULL OR pvc.year_from <= $2) AND (pvc.year_to IS NULL OR pvc.year_to >= $2)`; }
  const { rows } = await query(
    `SELECT p.* FROM products p
     JOIN product_vehicle_compatibility pvc ON pvc.product_id = p.id
     WHERE pvc.model_id = $1 ${yearClause} AND p.is_active = TRUE
     ORDER BY p.name`,
    params
  );
  res.json(rows);
});

// POST /api/products/:id/compatibility  { model_id, year_from, year_to }
router.post('/:id/compatibility', authorize('admin', 'manager'), async (req, res) => {
  const { model_id, year_from, year_to } = req.body;
  if (!model_id) return res.status(400).json({ error: 'model_id is required' });
  const { rows } = await query(
    `INSERT INTO product_vehicle_compatibility (product_id, model_id, year_from, year_to)
     VALUES ($1,$2,$3,$4) RETURNING *`,
    [req.params.id, model_id, year_from || null, year_to || null]
  );
  res.status(201).json(rows[0]);
});

// DELETE /api/products/compatibility/:compatId
router.delete('/compatibility/:compatId', authorize('admin', 'manager'), async (req, res) => {
  await query('DELETE FROM product_vehicle_compatibility WHERE id = $1', [req.params.compatId]);
  res.status(204).send();
});

export default router;
