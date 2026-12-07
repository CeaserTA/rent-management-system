const fs = require('node:fs'),
  path = require('node:path'),
  ts = require('typescript');
const root = path.resolve(__dirname, '..'),
  out = path.join(root, '.cache/unit');
for (const name of [
  'config',
  'crypto',
  'errors',
  'contracts',
  'tenant-contracts',
  'plan-features',
  'public-access-contracts',
  'storage',
  'service-timeout',
  'queue',
  'jobs',
  'recovery',
  'sql',
  'mariadb-database',
]) {
  const text = fs.readFileSync(path.join(root, 'src', name + '.ts'), 'utf8');
  const result = ts.transpileModule(text, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  });
  fs.mkdirSync(path.join(out, 'src'), { recursive: true });
  fs.writeFileSync(path.join(out, 'src', name + '.js'), result.outputText);
}
const text = fs.readFileSync(path.join(root, 'tests/unit.cjs'), 'utf8');
fs.mkdirSync(path.join(out, 'tests'), { recursive: true });
fs.writeFileSync(path.join(out, 'tests/unit.cjs'), text);
require(path.join(out, 'tests/unit.cjs'));
const adapters = fs.readFileSync(path.join(root, 'tests/adapters.cjs'), 'utf8');
fs.writeFileSync(path.join(out, 'tests/adapters.cjs'), adapters);
require(path.join(out, 'tests/adapters.cjs'));
const mariaDbSql = fs.readFileSync(path.join(root, 'tests/mariadb-sql.cjs'), 'utf8');
fs.writeFileSync(path.join(out, 'tests/mariadb-sql.cjs'), mariaDbSql);
require(path.join(out, 'tests/mariadb-sql.cjs'));
const cronJobs = fs.readFileSync(path.join(root, 'tests/cron-jobs.cjs'), 'utf8');
fs.writeFileSync(path.join(out, 'tests/cron-jobs.cjs'), cronJobs);
require(path.join(out, 'tests/cron-jobs.cjs'));
const mariadbMigrations = fs.readFileSync(path.join(root, 'tests/mariadb-migrations.cjs'), 'utf8');
fs.writeFileSync(path.join(out, 'tests/mariadb-migrations.cjs'), mariadbMigrations);
require(path.join(out, 'tests/mariadb-migrations.cjs'));
const mariaDbAdapter = fs.readFileSync(path.join(root, 'tests/mariadb-database.cjs'), 'utf8');
fs.writeFileSync(path.join(out, 'tests/mariadb-database.cjs'), mariaDbAdapter);
require(path.join(out, 'tests/mariadb-database.cjs'));
const plans=fs.readFileSync(path.join(root,'tests/plan-contracts.cjs'),'utf8');
fs.writeFileSync(path.join(out,'tests/plan-contracts.cjs'),plans);
require(path.join(out,'tests/plan-contracts.cjs'));
