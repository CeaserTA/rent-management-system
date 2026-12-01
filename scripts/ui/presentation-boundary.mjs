/** Compare presentation edits with private snapshots taken before the UI pass.
 * node scripts/ui/presentation-boundary.mjs [.cache/layout-audit]
 * AST comparisons ignore formatting. This complements browser tests; it does
 * not assert that the application's pre-existing business behavior is correct.
 */
import ts from 'typescript';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const baseline = process.argv[2] || '.cache/layout-audit';
const files = ['property-workspace.tsx', 'finance-workspace.tsx', 'lease-workspace.tsx', 'connected.tsx', 'ui.tsx'];
function tree(node) {
  const children = [];
  ts.forEachChild(node, child => { children.push(tree(child)); });
  return [node.kind, ts.isIdentifier(node) || ts.isStringLiteralLike(node) || ts.isNumericLiteral(node) ? node.text : null, children];
}
function inspect(source, file) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = { hooks: [], eventHandlers: [], requests: [], optionValues: [], validation: [], namedHandlers: [] };
  function visit(node) {
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(ast);
      if (/^use(State|Effect|Ref|Memo|Callback|Router|SyncExternalStore)$/.test(callee)) found.hooks.push(tree(node));
      if (/\b\w+Client\./.test(callee)) found.requests.push(tree(node));
    }
    if (ts.isJsxAttribute(node)) {
      const name = node.name.getText(ast);
      if (/^on[A-Z]/.test(name)) found.eventHandlers.push(tree(node));
      if (['required', 'readOnly', 'disabled', 'min', 'max', 'step', 'pattern', 'multiple'].includes(name)) found.validation.push(tree(node));
      if (name === 'value' && node.parent.parent.tagName?.getText(ast) === 'option') found.optionValues.push(tree(node));
    }
    if (ts.isFunctionDeclaration(node) && node.name && /^(handle|apply|load|select$|prepare$|done$|choose$|clear|open$|holds$|upload$|signOut$|run$)/.test(node.name.text)) found.namedHandlers.push(tree(node));
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return Object.fromEntries(Object.entries(found).map(([key, values]) => [key, values.map(value => JSON.stringify(value)).sort()]));
}
const results = [];
for (const file of files) {
  const before = inspect(readFileSync(join(baseline, file + '.baseline'), 'utf8'), file);
  const after = inspect(readFileSync(join('apps/web/src/components', file), 'utf8'), file);
  for (const category of Object.keys(before)) assert.deepEqual(after[category], before[category], `${file}: ${category} changed`);
  results.push({ file, pass: true, unchanged: Object.fromEntries(Object.entries(before).map(([key, values]) => [key, values.length])) });
}
// Runtime dropdown option IDs/order are recorded by the browser audit as well.
const before = JSON.parse(readFileSync(join(baseline, 'before/results.json'), 'utf8'));
const after = JSON.parse(readFileSync(join(baseline, 'after/results.json'), 'utf8'));
const dropdowns = [];
for (const oldRow of before.results) {
  const newRow = after.results.find(row => row.id === oldRow.id && row.width === oldRow.width);
  assert(newRow, `${oldRow.id}/${oldRow.width} missing`);
  assert.deepEqual(newRow.signatures.selects, oldRow.signatures.selects, `${oldRow.id}/${oldRow.width}: dropdown values/order changed`);
  dropdowns.push({ page: oldRow.page, width: oldRow.width, pass: true, selects: oldRow.signatures.selects.length });
}
writeFileSync(join(baseline, 'presentation-boundary.json'), JSON.stringify({ results, dropdowns }, null, 2) + '\n');
console.log(JSON.stringify(results, null, 2));
console.log(`PASS: ${dropdowns.length} runtime page/viewport dropdown inventories match; hooks, event handlers, validation attributes, named command handlers and client calls match the pre-task snapshots.`);
