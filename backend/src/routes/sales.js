import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { recordCashMovement, logAudit } from '../audit.js';

const router = Router();
router.use(authenticate);

async function nextInvoiceNumber(client) {
  const { rows } = await client.query(`SELECT value FROM settings WHERE key = 'invoice_prefix'`);
  const prefix = rows[0]?.value || 'INV-';
  const { rows: countRows } = await client.query(`SELECT COUNT(*)::int AS c FROM sales`);
  const next = countRows[0].c + 1;
  return `${prefix}${String(next).padStart(6, '0')}`;
}

// GET /api/sales?customer_id=&from=&to=&status=
router.get('/', async (req, res) => {
  const { customer_id, from, to, status, page = 1, limit = 50 } = req.query;
  const conditions = ['1=1'];
  const params = [];
  if (customer_id) { params.push(customer_id); conditions.push(`s.customer_id = $${params.length}`); }
  if (from) { params.push(from); conditions.push(`s.sale_date >= $${params.length}`); }
  if (to) { params.push(to); conditions.push(`s.sale_date <= $${params.length}`); }
  if (status) { params.push(status); conditions.push(`s.status = $${params.length}`); }

  const offset = (Number(page) - 1) * Number(limit);
  params.push(Number(limit), offset);

  const { rows } = await query(
    `SELECT s.*, c.name AS customer_name, u.name AS cashier_name
     FROM sales s
     LEFT JOIN customers c ON c.id = s.customer_id
     LEFT JOIN users u ON u.id = s.created_by
     WHERE ${conditions.join(' AND ')}
     ORDER BY s.sale_date DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  res.json(rows);
});

// GET /api/sales/:id  (full invoice with items)
router.get('/:id', async (req, res) => {
  const sale = await query(
    `SELECT s.*, c.name AS customer_name, c.phone AS customer_phone
     FROM sales s LEFT JOIN customers c ON c.id = s.customer_id WHERE s.id = $1`,
    [req.params.id]
  );
  if (!sale.rows[0]) return res.status(404).json({ error: 'Sale not found' });

  const items = await query(
    `SELECT si.*, p.name AS product_name, p.sku FROM sale_items si
     JOIN products p ON p.id = si.product_id WHERE si.sale_id = $1`,
    [req.params.id]
  );
  res.json({ ...sale.rows[0], items: items.rows });
});

// POST /api/sales  -- create a POS sale
// body: { customer_id, items: [{product_id, qty, unit_price, line_discount}], discount, tax, paid_amount, payment_type }
router.post('/', async (req, res) => {
  const { customer_id, items, discount = 0, tax = 0, paid_amount = 0, payment_type = 'cash' } = req.body;

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'At least one line item is required' });
  }

  try {
    const result = await withTransaction(async (client) => {
      let subtotal = 0;
      const resolvedItems = [];

      // Lock and validate stock for each product
      for (const item of items) {
        const { rows } = await client.query(
          'SELECT * FROM products WHERE id = $1 FOR UPDATE',
          [item.product_id]
        );
        const product = rows[0];
        if (!product) throw { status: 400, message: `Product ${item.product_id} not found` };
        if (Number(product.current_stock) < Number(item.qty)) {
          throw { status: 400, message: `Insufficient stock for ${product.name} (available: ${product.current_stock})` };
        }
        const unitPrice = item.unit_price !== undefined ? Number(item.unit_price) : Number(product.selling_price);
        const lineDiscount = Number(item.line_discount || 0);
        const lineTotal = unitPrice * Number(item.qty) - lineDiscount;
        subtotal += lineTotal;
        resolvedItems.push({ product, qty: Number(item.qty), unitPrice, lineDiscount, lineTotal });
      }

      const total = subtotal - Number(discount) + Number(tax);
      let paid = Number(paid_amount);
      let creditAmount = total - paid;

      // Credit-limit check
      if (creditAmount > 0 && customer_id) {
        const custRes = await client.query('SELECT * FROM customers WHERE id = $1 FOR UPDATE', [customer_id]);
        const customer = custRes.rows[0];
        if (!customer) throw { status: 400, message: 'Customer not found' };
        const available = Number(customer.credit_limit) - Number(customer.current_balance);
        if (Number(customer.credit_limit) > 0 && creditAmount > available) {
          throw {
            status: 400,
            message: `Credit limit exceeded. Available credit: ${available.toFixed(2)}, requested: ${creditAmount.toFixed(2)}`,
          };
        }
      } else if (creditAmount > 0 && !customer_id) {
        throw { status: 400, message: 'A customer must be selected for credit or partial sales' };
      }

      if (creditAmount < 0) { paid = total; creditAmount = 0; } // overpayment guard

      const invoiceNo = await nextInvoiceNumber(client);
      const saleRes = await client.query(
        `INSERT INTO sales (invoice_no, customer_id, subtotal, discount, tax, total, paid_amount, credit_amount, payment_type, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [invoiceNo, customer_id || null, subtotal, discount, tax, total, paid, creditAmount, payment_type, req.user.id]
      );
      const sale = saleRes.rows[0];

      for (const ri of resolvedItems) {
        await client.query(
          `INSERT INTO sale_items (sale_id, product_id, qty, unit_price, line_discount, line_total)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [sale.id, ri.product.id, ri.qty, ri.unitPrice, ri.lineDiscount, ri.lineTotal]
        );
        const newStock = Number(ri.product.current_stock) - ri.qty;
        await client.query('UPDATE products SET current_stock = $1, updated_at = now() WHERE id = $2', [newStock, ri.product.id]);
        await client.query(
          `INSERT INTO stock_movements (product_id, change_qty, balance_after, movement_type, reference_table, reference_id, created_by)
           VALUES ($1,$2,$3,'sale','sales',$4,$5)`,
          [ri.product.id, -ri.qty, newStock, sale.id, req.user.id]
        );
      }

      if (paid > 0) {
        await client.query(
          `INSERT INTO sale_payments (sale_id, customer_id, amount, method, created_by)
           VALUES ($1,$2,$3,'cash',$4)`,
          [sale.id, customer_id || null, paid, req.user.id]
        );
        await recordCashMovement(client, {
          txnType: 'sale', amount: paid, referenceTable: 'sales', referenceId: sale.id,
          note: `Sale ${invoiceNo}`,
        });
      }

      // Update customer ledger/balance if credit involved
      if (customer_id && (creditAmount > 0 || paid > 0)) {
        const custRes = await client.query('SELECT * FROM customers WHERE id = $1 FOR UPDATE', [customer_id]);
        const customer = custRes.rows[0];
        const newBalance = Number(customer.current_balance) + creditAmount; // only unpaid part increases balance
        await client.query('UPDATE customers SET current_balance = $1 WHERE id = $2', [newBalance, customer_id]);
        await client.query(
          `INSERT INTO customer_transactions (customer_id, description, debit, balance_after, reference_table, reference_id, created_by)
           VALUES ($1,$2,$3,$4,'sales',$5,$6)`,
          [customer_id, `Invoice ${invoiceNo}`, creditAmount, newBalance, sale.id, req.user.id]
        );
      }

      return { ...sale, items: resolvedItems.map((r) => ({ product_id: r.product.id, name: r.product.name, qty: r.qty, unit_price: r.unitPrice, line_total: r.lineTotal })) };
    });

    res.status(201).json(result);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

// POST /api/sales/:id/returns
// body: { items: [{sale_item_id, product_id, qty, condition}], reason }
router.post('/:id/returns', async (req, res) => {
  const { items, reason } = req.body;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'At least one return item is required' });
  }

  try {
    const result = await withTransaction(async (client) => {
      const saleRes = await client.query('SELECT * FROM sales WHERE id = $1 FOR UPDATE', [req.params.id]);
      const sale = saleRes.rows[0];
      if (!sale) throw { status: 404, message: 'Sale not found' };

      let refundAmount = 0;
      const returnRes = await client.query(
        `INSERT INTO sales_returns (sale_id, reason, created_by) VALUES ($1,$2,$3) RETURNING *`,
        [sale.id, reason || null, req.user.id]
      );
      const ret = returnRes.rows[0];

      for (const item of items) {
        const siRes = await client.query('SELECT * FROM sale_items WHERE id = $1 AND sale_id = $2', [item.sale_item_id, sale.id]);
        const saleItem = siRes.rows[0];
        if (!saleItem) throw { status: 400, message: `Sale item ${item.sale_item_id} not found on this invoice` };

        const lineRefund = Number(saleItem.unit_price) * Number(item.qty);
        refundAmount += lineRefund;

        await client.query(
          `INSERT INTO sales_return_items (return_id, sale_item_id, product_id, qty, condition)
           VALUES ($1,$2,$3,$4,$5)`,
          [ret.id, saleItem.id, item.product_id, item.qty, item.condition || 'resalable']
        );

        if (!item.condition || item.condition === 'resalable') {
          const prodRes = await client.query('SELECT * FROM products WHERE id = $1 FOR UPDATE', [item.product_id]);
          const newStock = Number(prodRes.rows[0].current_stock) + Number(item.qty);
          await client.query('UPDATE products SET current_stock = $1 WHERE id = $2', [newStock, item.product_id]);
          await client.query(
            `INSERT INTO stock_movements (product_id, change_qty, balance_after, movement_type, reference_table, reference_id, created_by)
             VALUES ($1,$2,$3,'sale_return','sales_returns',$4,$5)`,
            [item.product_id, item.qty, newStock, ret.id, req.user.id]
          );
        }
      }

      await client.query('UPDATE sales_returns SET refund_amount = $1 WHERE id = $2', [refundAmount, ret.id]);

      if (refundAmount > 0 && !sale.customer_id) {
        // cash refund on a walk-in cash sale
        await recordCashMovement(client, {
          txnType: 'refund', amount: -refundAmount, referenceTable: 'sales_returns', referenceId: ret.id,
          note: `Return against ${sale.invoice_no}`,
        });
      }

      // adjust customer balance if this was a credit sale
      if (sale.customer_id) {
        const custRes = await client.query('SELECT * FROM customers WHERE id = $1 FOR UPDATE', [sale.customer_id]);
        const customer = custRes.rows[0];
        const newBalance = Number(customer.current_balance) - refundAmount;
        await client.query('UPDATE customers SET current_balance = $1 WHERE id = $2', [newBalance, sale.customer_id]);
        await client.query(
          `INSERT INTO customer_transactions (customer_id, description, credit, balance_after, reference_table, reference_id, created_by)
           VALUES ($1,$2,$3,$4,'sales_returns',$5,$6)`,
          [sale.customer_id, `Return against ${sale.invoice_no}`, refundAmount, newBalance, ret.id, req.user.id]
        );
      }

      return { ...ret, refund_amount: refundAmount };
    });
    res.status(201).json(result);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

// PATCH /api/sales/:id/void  -- admin/manager only. Reverses stock and customer balance.
router.patch('/:id/void', authorize('admin', 'manager'), async (req, res) => {
  const { reason } = req.body;
  try {
    const result = await withTransaction(async (client) => {
      const saleRes = await client.query('SELECT * FROM sales WHERE id = $1 FOR UPDATE', [req.params.id]);
      const sale = saleRes.rows[0];
      if (!sale) throw { status: 404, message: 'Sale not found' };
      if (sale.status === 'void') throw { status: 400, message: 'Sale is already void' };

      const items = await client.query('SELECT * FROM sale_items WHERE sale_id = $1', [sale.id]);
      for (const item of items.rows) {
        const prodRes = await client.query('SELECT * FROM products WHERE id = $1 FOR UPDATE', [item.product_id]);
        const newStock = Number(prodRes.rows[0].current_stock) + Number(item.qty);
        await client.query('UPDATE products SET current_stock = $1 WHERE id = $2', [newStock, item.product_id]);
        await client.query(
          `INSERT INTO stock_movements (product_id, change_qty, balance_after, movement_type, reference_table, reference_id, note, created_by)
           VALUES ($1,$2,$3,'adjustment','sales',$4,$5,$6)`,
          [item.product_id, item.qty, newStock, sale.id, `Voided ${sale.invoice_no}`, req.user.id]
        );
      }

      if (sale.customer_id && Number(sale.credit_amount) > 0) {
        const custRes = await client.query('SELECT * FROM customers WHERE id = $1 FOR UPDATE', [sale.customer_id]);
        const newBalance = Number(custRes.rows[0].current_balance) - Number(sale.credit_amount);
        await client.query('UPDATE customers SET current_balance = $1 WHERE id = $2', [newBalance, sale.customer_id]);
        await client.query(
          `INSERT INTO customer_transactions (customer_id, description, credit, balance_after, reference_table, reference_id, created_by)
           VALUES ($1,$2,$3,$4,'sales',$5,$6)`,
          [sale.customer_id, `Voided invoice ${sale.invoice_no}`, sale.credit_amount, newBalance, sale.id, req.user.id]
        );
      }

      await client.query(`UPDATE sales SET status = 'void' WHERE id = $1`, [sale.id]);
      await logAudit({
        userId: req.user.id, action: 'sale.void', entityTable: 'sales', entityId: sale.id,
        oldValue: { status: sale.status, total: sale.total }, newValue: { status: 'void', reason: reason || null },
      });
      return { id: sale.id, invoice_no: sale.invoice_no, status: 'void' };
    });
    res.json(result);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

export default router;
