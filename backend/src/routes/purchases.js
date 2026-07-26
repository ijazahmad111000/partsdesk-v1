import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { authenticate } from '../middleware/auth.js';
import { recordCashMovement } from '../audit.js';

const router = Router();
router.use(authenticate);

async function nextPurchaseNumber(client) {
  const { rows } = await client.query(`SELECT COUNT(*)::int AS c FROM purchases`);
  return `PUR-${String(rows[0].c + 1).padStart(6, '0')}`;
}

router.get('/', async (req, res) => {
  const { supplier_id } = req.query;
  const params = []; let where = '1=1';
  if (supplier_id) { params.push(supplier_id); where = `p.supplier_id = $${params.length}`; }
  const { rows } = await query(
    `SELECT p.*, s.name AS supplier_name FROM purchases p JOIN suppliers s ON s.id = p.supplier_id
     WHERE ${where} ORDER BY p.purchase_date DESC LIMIT 200`,
    params
  );
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const p = await query(
    `SELECT p.*, s.name AS supplier_name FROM purchases p JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = $1`,
    [req.params.id]
  );
  if (!p.rows[0]) return res.status(404).json({ error: 'Purchase not found' });
  const items = await query(
    `SELECT pi.*, pr.name AS product_name, pr.sku FROM purchase_items pi
     JOIN products pr ON pr.id = pi.product_id WHERE pi.purchase_id = $1`,
    [req.params.id]
  );
  res.json({ ...p.rows[0], items: items.rows });
});

// POST /api/purchases  -- receive stock from a supplier
// body: { supplier_id, items: [{product_id, qty, unit_cost}], paid_amount }
router.post('/', async (req, res) => {
  const { supplier_id, items, paid_amount = 0 } = req.body;
  if (!supplier_id) return res.status(400).json({ error: 'supplier_id required' });
  if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'items required' });

  const result = await withTransaction(async (client) => {
    let subtotal = 0;
    const resolved = [];
    for (const item of items) {
      const total = Number(item.unit_cost) * Number(item.qty);
      subtotal += total;
      resolved.push({ ...item, lineTotal: total });
    }
    const total = subtotal;
    const due = total - Number(paid_amount);

    const purchaseNo = await nextPurchaseNumber(client);
    const pRes = await client.query(
      `INSERT INTO purchases (purchase_no, supplier_id, subtotal, total, paid_amount, due_amount, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [purchaseNo, supplier_id, subtotal, total, paid_amount, due, req.user.id]
    );
    const purchase = pRes.rows[0];

    for (const item of resolved) {
      await client.query(
        `INSERT INTO purchase_items (purchase_id, product_id, qty, unit_cost, line_total) VALUES ($1,$2,$3,$4,$5)`,
        [purchase.id, item.product_id, item.qty, item.unit_cost, item.lineTotal]
      );
      const prodRes = await client.query('SELECT * FROM products WHERE id = $1 FOR UPDATE', [item.product_id]);
      if (!prodRes.rows[0]) throw { status: 400, message: `Product ${item.product_id} not found` };
      const newStock = Number(prodRes.rows[0].current_stock) + Number(item.qty);
      await client.query('UPDATE products SET current_stock = $1, purchase_price = $2, updated_at = now() WHERE id = $3',
        [newStock, item.unit_cost, item.product_id]);
      await client.query(
        `INSERT INTO stock_movements (product_id, change_qty, balance_after, movement_type, reference_table, reference_id, created_by)
         VALUES ($1,$2,$3,'purchase','purchases',$4,$5)`,
        [item.product_id, item.qty, newStock, purchase.id, req.user.id]
      );
    }

    if (Number(paid_amount) > 0) {
      await client.query(
        `INSERT INTO purchase_payments (purchase_id, supplier_id, amount, created_by) VALUES ($1,$2,$3,$4)`,
        [purchase.id, supplier_id, paid_amount, req.user.id]
      );
      await recordCashMovement(client, {
        txnType: 'supplier_payment', amount: -Number(paid_amount), referenceTable: 'purchases', referenceId: purchase.id,
        note: `Purchase ${purchaseNo}`,
      });
    }

    // supplier ledger
    const lastTxn = await client.query(
      `SELECT balance_after FROM supplier_transactions WHERE supplier_id = $1 ORDER BY id DESC LIMIT 1`,
      [supplier_id]
    );
    const currentBalance = lastTxn.rows[0]?.balance_after || 0;
    const newBalance = Number(currentBalance) + due;
    await client.query(
      `INSERT INTO supplier_transactions (supplier_id, description, debit, balance_after, reference_table, reference_id, created_by)
       VALUES ($1,$2,$3,$4,'purchases',$5,$6)`,
      [supplier_id, `Purchase ${purchaseNo}`, due, newBalance, purchase.id, req.user.id]
    );

    return purchase;
  });
  res.status(201).json(result);
});

export default router;
