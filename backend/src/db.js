import pg from 'pg';
import dotenv from 'dotenv';
dotenv.config();

const { Pool } = pg;

const connectionString = process.env.DATABASE_URL;

// Neon (and most managed Postgres providers) require SSL, but local Docker/
// on-machine Postgres during development usually does not support it.
// Auto-detect based on the host, with an explicit PGSSL override available.
const useSSL =
  process.env.PGSSL === 'true' ||
  (process.env.PGSSL !== 'false' &&
    /neon\.tech|render\.com|amazonaws\.com|supabase\.co/i.test(connectionString || ''));

export const pool = new Pool({
  connectionString,
  ssl: useSSL ? { rejectUnauthorized: false } : false,
  // Neon's free tier suspends idle compute; give reconnects a bit more room
  // than the pg default so a "cold start" query doesn't fail outright.
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  // A dropped idle client (e.g. Neon suspending its compute after inactivity)
  // shouldn't take the whole API down — pg will open a fresh connection on
  // the next query. Only truly unexpected errors get logged loudly.
  console.error('PostgreSQL pool error (connection will be re-established on next query):', err.message);
});

// Helper to run a query
export const query = (text, params) => pool.query(text, params);

// Helper to run a callback inside a single transaction
export const withTransaction = async (fn) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};
