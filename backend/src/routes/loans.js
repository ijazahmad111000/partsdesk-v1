import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { authenticate } from '../middleware/auth.js';
import { recordCashMovement } from '../audit.js';

const router = Router();
router.use(authenticate);

router.get('/', async (req, res) => {
  const { customer_id } = req.query;
  const params = []; let where = '1=1';
  if (customer_id) { params.push(customer_id); where = `l.customer_id = $${params.length}`; }
  const { rows } = await query(
    `SELECT l.*, c.name AS customer_name FROM loans l JOIN customers c ON c.id = l.customer_id
     WHERE ${where} ORDER BY l.created_at DESC`,
    params
  );
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const loan = await query(
    `SELECT l.*, c.name AS customer_name FROM loans l JOIN customers c ON c.id = l.customer_id WHERE l.id = $1`,
    [req.params.id]
  );
  if (!loan.rows[0]) return res.status(404).json({ error: 'Loan not found' });
  const installments = await query(
    `SELECT * FROM loan_installments WHERE loan_id = $1 ORDER BY installment_no`,
    [req.params.id]
  );
  res.json({ ...loan.rows[0], installments: installments.rows });
});

// POST /api/loans -- create a formal loan with an even installment schedule
// body: { customer_id, principal, interest_amount, duration_months, start_date }
router.post('/', async (req, res) => {
  const { customer_id, principal, interest_amount = 0, duration_months, start_date } = req.body;
  if (!customer_id || !principal || !duration_months) {
    return res.status(400).json({ error: 'customer_id, principal and duration_months are required' });
  }

  const result = await withTransaction(async (client) => {
    const totalPayable = Number(principal) + Number(interest_amount);
    const installmentAmount = Math.round((totalPayable / duration_months) * 100) / 100;
    const { rows: countRows } = await client.query('SELECT COUNT(*)::int AS c FROM loans');
    const loanNo = `LN-${String(countRows[0].c + 1).padStart(5, '0')}`;
    const start = start_date ? new Date(start_date) : new Date();

    const { rows } = await client.query(
      `INSERT INTO loans (loan_no, customer_id, principal, interest_amount, total_payable, duration_months, installment_amount, start_date, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [loanNo, customer_id, principal, interest_amount, totalPayable, duration_months, installmentAmount, start.toISOString().slice(0,10), req.user.id]
    );
    const loan = rows[0];

    let remaining = totalPayable;
    for (let i = 1; i <= duration_months; i++) {
      const dueDate = new Date(start);
      dueDate.setMonth(dueDate.getMonth() + i);
      const amountDue = i === duration_months ? remaining : installmentAmount;
      remaining -= amountDue;
      await client.query(
        `INSERT INTO loan_installments (loan_id, installment_no, due_date, amount_due) VALUES ($1,$2,$3,$4)`,
        [loan.id, i, dueDate.toISOString().slice(0,10), amountDue]
      );
    }

    // Disbursing the loan increases customer's balance owed
    const custRes = await client.query('SELECT * FROM customers WHERE id = $1 FOR UPDATE', [customer_id]);
    const newBalance = Number(custRes.rows[0].current_balance) + totalPayable;
    await client.query('UPDATE customers SET current_balance = $1 WHERE id = $2', [newBalance, customer_id]);
    await client.query(
      `INSERT INTO customer_transactions (customer_id, description, debit, balance_after, reference_table, reference_id, created_by)
       VALUES ($1,$2,$3,$4,'loans',$5,$6)`,
      [customer_id, `Loan disbursed ${loanNo}`, totalPayable, newBalance, loan.id, req.user.id]
    );

    return loan;
  });
  res.status(201).json(result);
});

// POST /api/loans/:id/installments/:installmentId/pay
router.post('/:id/installments/:installmentId/pay', async (req, res) => {
  const { amount } = req.body;
  if (!amount || Number(amount) <= 0) return res.status(400).json({ error: 'amount must be > 0' });

  const result = await withTransaction(async (client) => {
    const instRes = await client.query(
      'SELECT * FROM loan_installments WHERE id = $1 AND loan_id = $2 FOR UPDATE',
      [req.params.installmentId, req.params.id]
    );
    const installment = instRes.rows[0];
    if (!installment) throw { status: 404, message: 'Installment not found' };

    const newPaid = Number(installment.amount_paid) + Number(amount);
    const status = newPaid >= Number(installment.amount_due) ? 'paid' : 'partial';
    await client.query('UPDATE loan_installments SET amount_paid = $1, status = $2 WHERE id = $3', [newPaid, status, installment.id]);

    await client.query(
      `INSERT INTO loan_payments (loan_id, installment_id, amount, created_by) VALUES ($1,$2,$3,$4)`,
      [req.params.id, installment.id, amount, req.user.id]
    );

    await recordCashMovement(client, {
      txnType: 'loan_payment', amount: Number(amount), referenceTable: 'loan_installments', referenceId: installment.id,
      note: `Installment #${installment.installment_no}`,
    });

    const loanRes = await client.query('SELECT * FROM loans WHERE id = $1', [req.params.id]);
    const loan = loanRes.rows[0];

    const custRes = await client.query('SELECT * FROM customers WHERE id = $1 FOR UPDATE', [loan.customer_id]);
    const newBalance = Number(custRes.rows[0].current_balance) - Number(amount);
    await client.query('UPDATE customers SET current_balance = $1 WHERE id = $2', [newBalance, loan.customer_id]);
    await client.query(
      `INSERT INTO customer_transactions (customer_id, description, credit, balance_after, reference_table, reference_id, created_by)
       VALUES ($1,$2,$3,$4,'loan_installments',$5,$6)`,
      [loan.customer_id, `Installment #${installment.installment_no} payment (${loan.loan_no})`, amount, newBalance, installment.id, req.user.id]
    );

    // close loan if all installments paid
    const remaining = await client.query(
      `SELECT COUNT(*)::int AS c FROM loan_installments WHERE loan_id = $1 AND status != 'paid'`,
      [req.params.id]
    );
    if (remaining.rows[0].c === 0) {
      await client.query(`UPDATE loans SET status = 'closed' WHERE id = $1`, [req.params.id]);
    }

    return { installment_id: installment.id, status, amount_paid: newPaid };
  });
  res.json(result);
});

export default router;
