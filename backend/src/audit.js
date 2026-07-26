import { query } from './db.js';

// If a cash register is currently open, record a cash movement against it.
// Safe to call even when no register is open (cash-only shops that don't use
// the register feature aren't blocked from selling).
export async function recordCashMovement(client, { txnType, amount, referenceTable, referenceId, note }) {
  if (!amount) return;
  try {
    const open = await client.query(`SELECT id FROM cash_registers WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1`);
    if (!open.rows[0]) return;
    await client.query(
      `INSERT INTO cash_transactions (register_id, txn_type, amount, reference_table, reference_id, note)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [open.rows[0].id, txnType, amount, referenceTable || null, referenceId || null, note || null]
    );
  } catch (err) {
    console.error('Failed to record cash movement:', err.message);
  }
}

// Fire-and-forget audit trail writer. Never throws into the calling request —
// an audit failure should not block the underlying business operation.
export async function logAudit({ userId, action, entityTable, entityId, oldValue, newValue }) {
  try {
    await query(
      `INSERT INTO audit_logs (user_id, action, entity_table, entity_id, old_value, new_value)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        userId || null,
        action,
        entityTable || null,
        entityId || null,
        oldValue !== undefined ? JSON.stringify(oldValue) : null,
        newValue !== undefined ? JSON.stringify(newValue) : null,
      ]
    );
  } catch (err) {
    console.error('Failed to write audit log:', err.message);
  }
}
