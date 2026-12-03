const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const { Database } = require('../dist/src/database.js');
const { passwordHash } = require('../dist/src/crypto.js');

async function createFirstAdmin(tx, email, password) {
  await tx.lock(92570, 'first-platform-administrator');
  if ((await tx.query('SELECT user_id FROM platform_operator_grants LIMIT 1 FOR UPDATE')).rowCount)
    throw new Error('Administrator grant history already exists.');
  const id = randomUUID();
  await tx.query(
    "INSERT INTO users(id,normalized_login,password_hash,display_name,credential_state) VALUES($1,$2,$3,'Platform Administrator','ready')",
    [id, email, await passwordHash(password)],
  );
  await tx.query(
    "INSERT INTO platform_operator_grants(user_id,permission_code,state) VALUES($1,'accounts.provision','active')",
    [id],
  );
}

async function main() {
  const url = process.env.MARIADB_MIGRATION_URL;
  const email = z.email().max(254).parse(process.env.ADMIN_EMAIL?.trim().toLowerCase());
  const password = z.string().min(12).max(128).parse(process.env.ADMIN_INITIAL_PASSWORD);
  if (!url?.startsWith('mysql://')) throw new Error('Missing MariaDB URL.');
  const db = new Database({ DATABASE_URL: url });
  try {
    await db.tx((tx) => createFirstAdmin(tx, email, password));
    console.log('First platform administrator created.');
  } finally {
    await db.close();
  }
}

if (require.main === module) main().catch((error) => {
  console.error('Administrator setup failed.', error.code || error.name);
  process.exitCode = 1;
});
module.exports = { createFirstAdmin };
