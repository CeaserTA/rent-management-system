const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
process.loadEnvFile?.('.env.migration');
const { Pool } = require('pg');
(async () => {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Synthetic fixtures are prohibited in production.');
  const url = new URL(process.env.MIGRATION_DATABASE_URL);
  if (url.hostname !== '127.0.0.1' || url.port !== '55437' || url.pathname !== '/rental_dev')
    throw new Error('Seed target must be the isolated workspace rental_dev database.');
  const file = path.resolve('../../.cache/phase1/fixtures.json');
  let f;
  if (fs.existsSync(file)) f = JSON.parse(fs.readFileSync(file, 'utf8'));
  else {
    const user = (email, name) => ({
      id: crypto.randomUUID(),
      email,
      name,
      password: crypto.randomBytes(24).toString('base64url'),
    });
    f = {
      label: 'SYNTHETIC_PHASE_1_ONLY',
      users: {
        landlord1: user('landlord.one@example.test', 'Sample Landlord One'),
        landlord2: user('landlord.two@example.test', 'Sample Landlord Two'),
        staff: user('staff.multi@example.test', 'Sample Optional Staff'),
        tenant1: user('tenant.one@example.test', 'Sample Tenant One'),
        tenant2: user('tenant.two@example.test', 'Sample Tenant Two'),
        operator: user('operator@example.test', 'Sample Platform Operator'),
        unlinked: user('unlinked@example.test', 'Sample Unlinked Identity'),
      },
      accounts: [crypto.randomUUID(), crypto.randomUUID()],
      resources: [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()],
      memberships: [
        crypto.randomUUID(),
        crypto.randomUUID(),
        crypto.randomUUID(),
        crypto.randomUUID(),
      ],
      tenantLinks: [crypto.randomUUID(), crypto.randomUUID()],
    };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(f, null, 2), { mode: 0o600 });
  }
  const { passwordHash } = require('../dist/src/crypto.js');
  const pool = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL }),
    c = await pool.connect();
  try {
    await c.query('BEGIN');
    for (const u of Object.values(f.users)) {
      const existing = await c.query('SELECT id,password_hash FROM users WHERE id=$1', [u.id]);
      if (!existing.rowCount)
        await c.query(
          'INSERT INTO users(id,normalized_login,password_hash,display_name) VALUES($1,$2,$3,$4)',
          [u.id, u.email, await passwordHash(u.password), u.name],
        );
      else if (existing.rows[0].password_hash.startsWith('scrypt$32768$8$1$'))
        await c.query('UPDATE users SET password_hash=$2 WHERE id=$1', [
          u.id,
          await passwordHash(u.password),
        ]);
    }
    for (let i = 0; i < 2; i++) {
      await c.query(
        "INSERT INTO landlord_accounts(id,principal_user_id,name,state,default_currency,timezone) VALUES($1,$2,$3,'draft','UGX','Africa/Kampala') ON CONFLICT DO NOTHING",
        [
          f.accounts[i],
          f.users[i ? 'landlord2' : 'landlord1'].id,
          'Foundation Sample Account ' + (i + 1),
        ],
      );
      await c.query(
        "INSERT INTO memberships(id,account_id,user_id,role_code,state) VALUES($1,$2,$3,'landlord','active') ON CONFLICT DO NOTHING",
        [f.memberships[i], f.accounts[i], f.users[i ? 'landlord2' : 'landlord1'].id],
      );
      await c.query("UPDATE landlord_accounts SET state='active' WHERE id=$1 AND state='draft'", [
        f.accounts[i],
      ]);
    }
    for (const [i, owner, account] of [
      [0, f.users.tenant1.id, f.accounts[0]],
      [1, f.users.tenant2.id, f.accounts[0]],
      [2, null, f.accounts[1]],
    ])
      await c.query(
        "INSERT INTO protected_resources(id,account_id,parent_kind,display_name,owner_user_id,access_class) VALUES($1,$2,'foundation_fixture',$3,$4,$5) ON CONFLICT DO NOTHING",
        [
          f.resources[i],
          account,
          'Synthetic parent ' + (i + 1),
          owner,
          owner ? 'tenant_read' : 'staff',
        ],
      );
    for (let i = 0; i < 2; i++)
      await c.query(
        "INSERT INTO memberships(id,account_id,user_id,role_code,state) VALUES($1,$2,$3,$4,'active') ON CONFLICT DO NOTHING",
        [f.memberships[i + 2], f.accounts[i], f.users.staff.id, i ? 'assistant' : 'accountant'],
      );
    for (let i = 0; i < 2; i++) {
      for (const code of [
        'files.read',
        'files.upload',
        'files.identity',
        'audit.read',
        'foundation.read',
      ])
        await c.query(
          'INSERT INTO membership_grants(account_id,membership_id,permission_code) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
          [f.accounts[i], f.memberships[i], code],
        );
      for (const code of ['files.read', 'files.upload', 'foundation.read'])
        await c.query(
          'INSERT INTO membership_grants(account_id,membership_id,permission_code,resource_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
          [f.accounts[i], f.memberships[i + 2], code, f.resources[i ? 2 : 0]],
        );
      await c.query(
        'INSERT INTO account_policy_versions(account_id,policy_key,value) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
        [
          f.accounts[i],
          'R-02',
          JSON.stringify({
            landlordOwnConfirmation: true,
            reasonRequired: true,
            staffSelfApproval: false,
            staffNeedsLandlord: true,
          }),
        ],
      );
      await c.query(
        'INSERT INTO account_policy_versions(account_id,policy_key,value) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
        [
          f.accounts[i],
          'R-04',
          JSON.stringify({
            landlordExplicitConfirmation: true,
            staffPendingApproval: true,
            delegationEnabled: false,
          }),
        ],
      );
    }
    for (let i = 0; i < 2; i++)
      await c.query(
        "INSERT INTO tenant_links(id,account_id,user_id,resource_id,state) VALUES($1,$2,$3,$4,'active') ON CONFLICT DO NOTHING",
        [f.tenantLinks[i], f.accounts[0], f.users[i ? 'tenant2' : 'tenant1'].id, f.resources[i]],
      );
    await c.query(
      "INSERT INTO platform_operator_grants(user_id,permission_code,state) VALUES($1,'accounts.provision','active') ON CONFLICT DO NOTHING",
      [f.users.operator.id],
    );
    await c.query('COMMIT');
    console.log(
      'Synthetic development fixtures ready. Credentials are in ignored .cache/phase1/fixtures.json; no production account created.',
    );
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
})().catch((e) => {
  console.error('Fixture setup failed:', e.code ?? e.message);
  process.exitCode = 1;
});
