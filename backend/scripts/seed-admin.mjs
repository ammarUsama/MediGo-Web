import 'dotenv/config';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const { Pool } = pg;

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? '';
  const name = (process.env.ADMIN_NAME ?? 'MediGo Admin').trim();

  if (!email || !password || password.length < 8) {
    console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (min 8 chars) in .env before running seed:admin.');
    process.exit(1);
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const existing = await pool.query('SELECT id, role FROM "User" WHERE lower(email) = $1', [email]);
    const passwordHash = await bcrypt.hash(password, 10);

    if (existing.rowCount > 0) {
      await pool.query(
        'UPDATE "User" SET role = $1, "passwordHash" = $2, "isActive" = true, "updatedAt" = now() WHERE id = $3',
        ['ADMIN', passwordHash, existing.rows[0].id],
      );
      console.log(`Updated existing admin account (${email}, id=${existing.rows[0].id}).`);
    } else {
      const inserted = await pool.query(
        `INSERT INTO "User" (name, email, "passwordHash", role, "isActive")
         VALUES ($1, $2, $3, 'ADMIN', true)
         RETURNING id`,
        [name, email, passwordHash],
      );
      console.log(`Created first admin account (${email}, id=${inserted.rows[0].id}).`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Admin seed failed:', err.message);
  process.exit(1);
});
