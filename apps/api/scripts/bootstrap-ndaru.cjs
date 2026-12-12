#!/usr/bin/env node
/**
 * Explicit Ndaru Rentals single-organization & Super Admin bootstrap script (CR-012).
 *
 * Security rules:
 * - Never auto-selects the first landlord_accounts row in the database.
 * - Never promotes legacy platform_operator_grants users automatically.
 * - Requires explicit --account-id (bind mode) or --create (new org mode), plus
 *   explicit --super-admin-email (or NDARU_SUPER_ADMIN_EMAIL).
 *
 * Usage:
 *   Bind existing organization & promote explicit Super Admin:
 *     node apps/api/scripts/bootstrap-ndaru.cjs \
 *       --account-id <uuid> \
 *       --super-admin-email admin@ndarurentals.example \
 *       [--rename]
 *
 *   Create fresh Ndaru Rentals organization & first Super Admin:
 *     node apps/api/scripts/bootstrap-ndaru.cjs \
 *       --create \
 *       --super-admin-email admin@ndarurentals.example \
 *       --super-admin-name "Ndaru Super Admin" \
 *       --super-admin-password "<min-12-char-password>"
 */

const { randomUUID } = require('node:crypto');
const mysql = require('mysql2/promise');
const { passwordHash } = require('../dist/src/crypto.js');

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SUPER_ADMIN_GRANTS = [
  'foundation.read',
  'files.read',
  'files.upload',
  'files.identity',
  'audit.read',
  'properties.read',
  'properties.manage',
  'ownership.read',
  'ownership.manage',
  'ownership.activate',
  'tenants.read',
  'tenants.manage',
  'tenants.identity',
  'tenants.verify',
  'tenants.invite',
  'leases.read',
  'leases.manage',
  'leases.activate',
  'leases.documents',
  'moveouts.manage',
  'moveouts.close',
  'invoices.read',
  'invoices.generate',
  'invoices.manage',
  'invoices.correct',
  'payments.read',
  'payments.record',
  'payments.refund',
  'deposits.read',
  'deposits.record',
  'deposits.refund',
  'expenses.read',
  'expenses.manage',
  'expenses.approve',
  'reports.read',
  'reports.issue',
  'reports.export',
];

async function main() {
  const args = parseArgs(process.argv);
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl || !dbUrl.startsWith('mysql://')) {
    console.error('Error: DATABASE_URL (mysql://...) is required.');
    process.exit(1);
  }

  const createMode = Boolean(args.create);
  const accountId = (args['account-id'] || process.env.NDARU_ORGANIZATION_ID || '').trim().toLowerCase();
  const email = (args['super-admin-email'] || process.env.NDARU_SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  const displayName = (args['super-admin-name'] || process.env.NDARU_SUPER_ADMIN_NAME || 'Ndaru Super Admin').trim();
  const password = args['super-admin-password'] || process.env.NDARU_SUPER_ADMIN_PASSWORD || '';
  const rename = Boolean(args.rename);

  if (!email || !email.includes('@')) {
    console.error('Error: --super-admin-email (or NDARU_SUPER_ADMIN_EMAIL) is required.');
    process.exit(1);
  }

  if (!createMode && (!accountId || !UUID_RE.test(accountId))) {
    console.error('Error: Specify either --account-id <uuid> (bind mode) or --create (new org mode). Never auto-selects an account.');
    process.exit(1);
  }

  const parsed = new URL(dbUrl);
  const conn = await mysql.createConnection({
    host: parsed.hostname,
    port: Number(parsed.port || 3306),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.replace(/^\//, ''),
  });

  try {
    await conn.beginTransaction();

    if (createMode) {
      if (!password || password.length < 12) {
        throw new Error('In --create mode, --super-admin-password (min 12 chars) is required.');
      }

      const [existingUsers] = await conn.execute(
        'SELECT id FROM users WHERE normalized_login = ?',
        [email],
      );
      let userId;
      if (existingUsers.length > 0) {
        userId = existingUsers[0].id;
      } else {
        userId = randomUUID();
        const hash = await passwordHash(password);
        await conn.execute(
          `INSERT INTO users (id, normalized_login, password_hash, display_name, credential_state, status, auth_version)
           VALUES (?, ?, ?, ?, 'ready', 'active', 1)`,
          [userId, email, hash, displayName],
        );
      }

      const newOrgId = randomUUID();
      const partyId = randomUUID();
      const membershipId = randomUUID();

      await conn.execute(
        `INSERT INTO landlord_accounts (id, principal_user_id, name, state, default_currency, timezone, locale)
         VALUES (?, ?, 'Ndaru Rentals', 'draft', 'UGX', 'Africa/Kampala', 'en-UG')`,
        [newOrgId, userId],
      );

      await conn.execute(
        `INSERT INTO ownership_parties (id, account_id, party_type, legal_name, state)
         VALUES (?, ?, 'organization', 'Ndaru Rentals', 'active')`,
        [partyId, newOrgId],
      );

      await conn.execute(
        `INSERT INTO memberships (id, account_id, user_id, role_code, is_super_admin, state, grant_version)
         VALUES (?, ?, ?, 'landlord', TRUE, 'active', 1)`,
        [membershipId, newOrgId, userId],
      );

      await conn.execute(
        `UPDATE landlord_accounts SET landlord_party_id = ?, state = 'active' WHERE id = ?`,
        [partyId, newOrgId],
      );

      for (const perm of SUPER_ADMIN_GRANTS) {
        await conn.execute(
          `INSERT INTO membership_grants (id, account_id, membership_id, permission_code, resource_id)
           VALUES (?, ?, ?, ?, NULL)`,
          [randomUUID(), newOrgId, membershipId, perm],
        );
      }

      await conn.commit();
      console.log(JSON.stringify({
        mode: 'create',
        organizationId: newOrgId,
        organizationName: 'Ndaru Rentals',
        superAdminUserId: userId,
        superAdminEmail: email,
        membershipId,
        nextStep: `Set NDARU_ORGANIZATION_ID=${newOrgId} in apps/api/.env`,
      }, null, 2));
      return;
    }

    // Bind mode: verify explicit accountId and explicit user email
    const [accounts] = await conn.execute(
      `SELECT id, name, principal_user_id, state FROM landlord_accounts WHERE id = ?`,
      [accountId],
    );
    if (accounts.length === 0) {
      throw new Error(`Account ${accountId} not found.`);
    }
    const account = accounts[0];
    if (account.state !== 'active') {
      throw new Error(`Account ${accountId} is not active (state=${account.state}).`);
    }

    if (rename && account.name !== 'Ndaru Rentals') {
      await conn.execute(
        `UPDATE landlord_accounts SET name = 'Ndaru Rentals', updated_at = UTC_TIMESTAMP(6) WHERE id = ?`,
        [accountId],
      );
    }

    const [users] = await conn.execute(
      `SELECT id, display_name, status FROM users WHERE normalized_login = ?`,
      [email],
    );
    if (users.length === 0) {
      throw new Error(`User ${email} not found.`);
    }
    const user = users[0];
    if (user.status !== 'active') {
      throw new Error(`User ${email} is not active (status=${user.status}).`);
    }

    const [memberships] = await conn.execute(
      `SELECT id, role_code, state FROM memberships WHERE account_id = ? AND user_id = ?`,
      [accountId, user.id],
    );

    let membershipId;
    if (memberships.length > 0) {
      membershipId = memberships[0].id;
      await conn.execute(
        `UPDATE memberships
         SET is_super_admin = TRUE, state = 'active', grant_version = grant_version + 1, updated_at = UTC_TIMESTAMP(6)
         WHERE id = ? AND account_id = ?`,
        [membershipId, accountId],
      );
    } else {
      membershipId = randomUUID();
      await conn.execute(
        `INSERT INTO memberships (id, account_id, user_id, role_code, is_super_admin, state, grant_version)
         VALUES (?, ?, ?, 'assistant', TRUE, 'active', 1)`,
        [membershipId, accountId, user.id],
      );
    }

    // Ensure full org-wide grants exist for the Super Admin membership
    await conn.execute(
      `DELETE FROM membership_grants WHERE account_id = ? AND membership_id = ?`,
      [accountId, membershipId],
    );
    for (const perm of SUPER_ADMIN_GRANTS) {
      await conn.execute(
        `INSERT INTO membership_grants (id, account_id, membership_id, permission_code, resource_id)
         VALUES (?, ?, ?, ?, NULL)`,
        [randomUUID(), accountId, membershipId, perm],
      );
    }

    await conn.commit();
    console.log(JSON.stringify({
      mode: 'bind',
      organizationId: accountId,
      organizationName: rename ? 'Ndaru Rentals' : account.name,
      superAdminUserId: user.id,
      superAdminEmail: email,
      membershipId,
      nextStep: `Set NDARU_ORGANIZATION_ID=${accountId} in apps/api/.env`,
    }, null, 2));
  } catch (err) {
    await conn.rollback();
    console.error('Bootstrap failed:', err.message);
    process.exit(1);
  } finally {
    await conn.end();
  }
}

main();
