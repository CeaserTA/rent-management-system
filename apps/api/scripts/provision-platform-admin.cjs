const { Pool } = require('pg');
const path = require('path');
process.loadEnvFile(path.join(__dirname, '../.env.migration'));
process.loadEnvFile(path.join(__dirname, '../.env'));

const { passwordHash } = require('../dist/src/crypto.js');

async function main() {
  const email = 'admin@rental.local';
  const password = process.env.ADMIN_INITIAL_PASSWORD || 'AdminPassword123!';
  const displayName = 'Platform Administrator';

  const pool = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  const hash = await passwordHash(password);

  const res = await pool.query(
    `INSERT INTO users (id, normalized_login, password_hash, display_name, credential_state, status, auth_version)
     VALUES (gen_random_uuid(), $1, $2, $3, 'ready', 'active', 1)
     ON CONFLICT (normalized_login) DO UPDATE
     SET password_hash = EXCLUDED.password_hash, credential_state = 'ready', status = 'active'
     RETURNING id`,
    [email, hash, displayName]
  );

  const userId = res.rows[0].id;

  await pool.query(
    `INSERT INTO platform_operator_grants (user_id, permission_code, state)
     VALUES ($1, 'accounts.provision', 'active')
     ON CONFLICT (user_id, permission_code) DO UPDATE
     SET state = 'active'`,
    [userId]
  );

  console.log('Platform admin provisioned successfully:');
  console.log('  User ID:', userId);
  console.log('  Login Email:', email);
  console.log('  Password:', password);
  console.log('  Permission: accounts.provision (active)');

  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
