const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto'),
  { spawnSync } = require('node:child_process'),
  { Pool } = require('pg');
process.loadEnvFile('.env');
process.loadEnvFile('.env.migration');
process.loadEnvFile('.env.identity');
(async () => {
  if (process.env.NODE_ENV === 'production' || process.env.STORAGE_DRIVER !== 'local')
    throw new Error(
      'This check is restricted to the isolated native development database and local object store.',
    );
  const root = path.resolve('../..'),
    url = new URL(process.env.MIGRATION_DATABASE_URL);
  if (url.hostname !== '127.0.0.1' || url.port !== '55437' || url.pathname !== '/rental_dev')
    throw new Error('Unexpected backup target.');
  const secret = JSON.parse(
      fs.readFileSync(path.join(root, '.cache/phase1/dev-secrets.json'), 'utf8'),
    ),
    bin = process.env.POSTGRES_BIN || 'C:/Program Files/PostgreSQL/18/bin';
  const suffix = crypto.randomBytes(6).toString('hex'),
    folder = path.join(
      root,
      '.cache/phase1/backups',
      new Date().toISOString().replace(/[:.]/g, '-') + '-' + suffix,
    );
  fs.mkdirSync(folder, { recursive: true, mode: 448 });
  if (!fs.realpathSync(folder).startsWith(root + path.sep))
    throw new Error('Backup must stay in workspace.');
  const dump = path.join(folder, 'database.dump'),
    restoreName = 'rental_restore_' + suffix;
  if (!/^rental_restore_[a-f0-9]{12}$/.test(restoreName))
    throw new Error('Invalid restore database name.');
  function command(name, args, password) {
    const r = spawnSync(path.join(bin, name + '.exe'), args, {
      env: { ...process.env, PGPASSWORD: password },
      encoding: 'utf8',
      windowsHide: true,
    });
    if (r.status !== 0)
      throw new Error(name + ' failed (' + r.status + '): ' + String(r.stderr).slice(0, 500));
  }
  const admin = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL });
  let restored;
  try {
    const tables = [
        'users',
        'memberships',
        'files',
        'audit_events',
        'outbox_events',
        'processed_events',
        'ownership_parties',
        'account_invitations',
        'invitation_deliveries',
        'provisioning_requests',
        'membership_grants',
        'account_policy_versions',
        'properties',
        'units',
        'ownership_arrangements',
        'ownership_shares',
        'unit_reservations',
        'occupancy_blocks',
        'tenants',
        'tenant_identity_documents',
        'identity_verifications',
        'identity_exceptions',
        'tenant_identity_attachments',
        'tenant_links',
        'tenant_portal_invitations',
        'tenant_portal_deliveries',
        'leases',
        'lease_terms_versions',
        'lease_events',
        'lease_attachments',
        'deposit_accounts',
        'move_outs',
        'move_out_checks',
        'invoice_counters',
        'billing_periods',
        'rent_invoices',
        'invoice_lines',
        'invoice_adjustments',
        'invoice_correction_requests',
        'late_fee_assessments',
        'invoice_events',
        'billing_work',
        'payment_counters',
        'payments',
        'payment_funds',
        'advance_period_reservations',
        'payment_allocations',
        'payment_refunds',
        'financial_correction_requests',
        'deposit_entries',
        'receipts',
        'provider_configs',
        'provider_events',
        'sms_configs',
        'notifications',
        'notification_attempts',
      ],
      before = {};
    const exporter = await admin.connect();
    try {
      await exporter.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const snapshot = (await exporter.query('SELECT pg_export_snapshot() AS id')).rows[0].id;
      // pg_dump and comparison counts must observe the same committed database image.
      for (const table of tables)
        before[table] = Number(
          (await exporter.query('SELECT count(*) FROM ' + table)).rows[0].count,
        );
      command(
        'pg_dump',
        [
          '--host',
          '127.0.0.1',
          '--port',
          '55437',
          '--username',
          'rental_backup',
          '--no-password',
          '--dbname',
          'rental_dev',
          '--snapshot',
          snapshot,
          '--format=custom',
          '--no-owner',
          '--no-acl',
          '--file',
          dump,
        ],
        secret.backup,
      );
    } finally {
      await exporter.query('ROLLBACK');
      exporter.release();
    }
    const source = path.resolve(process.env.STORAGE_DIR),
      objects = path.join(folder, 'objects');
    if (!source.startsWith(path.join(root, '.cache/phase1') + path.sep))
      throw new Error('Object-store path is outside isolated development storage.');
    fs.cpSync(source, objects, { recursive: true, errorOnExist: true });
    await admin.query('CREATE DATABASE ' + restoreName + ' OWNER rental_migrator');
    command(
      'pg_restore',
      [
        '--host',
        '127.0.0.1',
        '--port',
        '55437',
        '--username',
        'rental_migrator',
        '--no-password',
        '--dbname',
        restoreName,
        '--single-transaction',
        '--no-owner',
        '--no-acl',
        dump,
      ],
      secret.migration,
    );
    const restoreURL = new URL(process.env.MIGRATION_DATABASE_URL);
    restoreURL.pathname = '/' + restoreName;
    restored = new Pool({ connectionString: restoreURL.toString() });
    const counts = {};
    for (const table of tables) {
      const n = Number((await restored.query('SELECT count(*) FROM ' + table)).rows[0].count);
      if (n !== before[table]) throw new Error('Restored row count mismatch: ' + table);
      counts[table] = n;
    }
    const clean = (
      await restored.query("SELECT clean_object_key,sha256 FROM files WHERE scan_state='clean'")
    ).rows;
    if (!clean.length) throw new Error('No clean file fixture available for object restore proof.');
    for (const file of clean) {
      const object = path.resolve(objects, file.clean_object_key);
      if (!object.startsWith(objects + path.sep)) throw new Error('Invalid restored object key.');
      const hash = crypto.createHash('sha256').update(fs.readFileSync(object)).digest('hex');
      if (hash !== file.sha256) throw new Error('Restored private file checksum mismatch.');
    }
    const { config } = require('../dist/src/config.js'),
      { identityOpen } = require('../dist/src/tenant-crypto.js');
    const identityRows = (
      await restored.query(
        'SELECT account_id,tenant_id,id,identifier_ciphertext FROM tenant_identity_documents',
      )
    ).rows;
    for (const row of identityRows) {
      const value = identityOpen(
        row.identifier_ciphertext,
        config(),
        'identifier:' + row.account_id + ':' + row.tenant_id + ':' + row.id,
      );
      if (typeof value !== 'string' || value.length < 3)
        throw new Error(
          'Restored protected identity could not be opened with the current development key.',
        );
    }
    const result = {
      status: 'PASS_LOCAL_DEVELOPMENT_ONLY',
      databaseDumpBytes: fs.statSync(dump).size,
      restoredDatabase: restoreName,
      rowCounts: counts,
      cleanFilesVerified: clean.length,
      identityRowsDecrypted: identityRows.length,
      coldKeyRecovery: false,
      snapshotConsistent: true,
      objectStoreCopied: true,
      originalDatabaseUnmodified: true,
      offsiteOrEncryptedRecovery: false,
      stagingRecovery: false,
    };
    fs.writeFileSync(
      path.join(root, '.cache/phase1/backup-result.json'),
      JSON.stringify(result, null, 2),
    );
    console.log(
      'Local database and private-object restore verified; clean-file checksums:',
      clean.length,
    );
    console.log('Ignored development recovery bundle:', path.relative(root, folder));
  } finally {
    await restored?.end();
    await admin.end();
  }
})().catch((e) => {
  console.error('Restore verification failed:', e.message);
  process.exitCode = 1;
});
