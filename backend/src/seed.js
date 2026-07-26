// Creates the first admin user. Usage: node src/seed.js admin@example.com yourpassword "Admin Name"
import bcrypt from 'bcryptjs';
import { pool } from './db.js';

async function main() {
  const [, , email, password, name = 'Admin'] = process.argv;
  if (!email || !password) {
    console.log('Usage: node src/seed.js <email> <password> [name]');
    process.exit(1);
  }
  const hash = await bcrypt.hash(password, 10);
  const roleRes = await pool.query(`SELECT id FROM roles WHERE name = 'admin'`);
  await pool.query(
    `INSERT INTO users (name, email, password_hash, role_id) VALUES ($1,$2,$3,$4)
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    [name, email, hash, roleRes.rows[0].id]
  );
  console.log(`✅ Admin user ready: ${email}`);
  await pool.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
