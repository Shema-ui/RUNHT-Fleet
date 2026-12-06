// Creates the first super administrator from ADMIN_EMAIL and ADMIN_PASSWORD. Does nothing if users already exist.
const bcrypt = require('bcryptjs');
const pool = require('./db');

async function seed() {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  const name = String(process.env.ADMIN_NAME || 'Administrator').trim();

  if (!email || password.length < 12) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12 characters or more) in .env first.');
  }

  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM users');
  if (n > 0) {
    console.log('Users already exist. Nothing to do.');
    return;
  }

  const hash = await bcrypt.hash(password, 12);
  await pool.query('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)', [
    name,
    email,
    hash,
    'super_admin',
  ]);
  console.log('Super administrator created for', email);
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
