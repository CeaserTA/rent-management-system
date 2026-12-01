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
  'plan-features',
  'public-access-contracts',
  'storage',
  'service-timeout',
  'queue',
  'recovery',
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
const plans=fs.readFileSync(path.join(root,'tests/plan-contracts.cjs'),'utf8');
fs.writeFileSync(path.join(out,'tests/plan-contracts.cjs'),plans);
require(path.join(out,'tests/plan-contracts.cjs'));
