/** Assemble the local evidence viewer from actual browser results, without a server.
 * node scripts/ui/layout-report.mjs
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { relative, resolve } from 'node:path';
const root = resolve('.cache/layout-audit');
const read = file => JSON.parse(readFileSync(resolve(root, file), 'utf8'));
const before = read('before/results.json');
const after = read('after/results.json');
const boundary = read('presentation-boundary.json');
const interactions = read('interactions/results.json');
const html = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const causes = {
  properties: 'The nearly equal master/detail split left too little width for the units table. Nested grid children and the non-wrapping section headings retained intrinsic widths; action buttons wrapped vertically. Property rows now use two columns, retaining the unit count below the address. The 360px list leaves the detail panel flexible. Long unit labels use cards; ordinary labels use compact rows. The Ownership heading had the same non-wrapping bug, independently confirmed at 504px scroll width in a 390px viewport and fixed to 390px.',
  tenants: 'The list used an implicit auto grid track whose minimum was the unbroken tenant-row content. Rows grew outside the 312px list while its existing clipping concealed the problem. A minmax(0,1fr) track and wrapping text keep the real content inside the list.',
  leases: 'The list received roughly half of the master/detail area. Names, property/unit context, dates and actions competed for that width. A minimum 650px list, stable date/status/action columns, nowrap dates and tenant-name ellipsis with the full title tooltip prevent the tall rows. Layout stacks below 1100px.',
  invoices: 'The list shared half the area with an empty detail placeholder, forcing long tenancy and billing-period text into tall rows. An unselected list now uses the available width; a selected list gets a useful minimum, with stacking below 1100px. Reduced vertical cell padding keeps the recorded desktop rows at or below 120px without hiding text.',
  'move-outs': 'The generic auto-fit form treated the Lease, date, disposition, reason and submit area as equal 175px tracks. The submit button could not fit its track, and the one-line reason field concealed text. The closure now has three field columns, a full-width textarea and a separate footer with an independent helper and right-aligned button; fields stack on mobile. The duplicated lease list inherited the Leases sizing problem.',
  team: 'An implicit grid track and card retained the tables’ min-content width, expanding the cards beyond the mobile workspace. At 1024px the actions wrapped and produced 125px rows. Shrinkable cards/containers and a dedicated horizontal action area repair the layout; only narrow-screen table wrappers may scroll.',
};
const files = [
  'apps/web/src/app/globals.css',
  'apps/web/src/components/property-workspace.tsx',
  'apps/web/src/components/lease-workspace.tsx',
  'apps/web/src/components/finance-workspace.tsx',
  'apps/web/src/components/connected.tsx',
  'apps/web/src/components/ui.tsx',
  'apps/web/e2e-foundation/leases.spec.ts',
  'scripts/ui/layout-audit.mjs',
  'scripts/ui/layout-interactions.mjs',
  'scripts/ui/presentation-boundary.mjs',
  'scripts/ui/layout-report.mjs',
];
function regressions(file) {
  const source = read('regression-initial/' + file);
  const tests = [];
  const walk = suite => {
    for (const spec of suite.specs || []) for (const test of spec.tests || []) {
      const last = test.results.at(-1);
      tests.push({ title: spec.title, file: spec.file, line: spec.line, status: last?.status, error: last?.error?.message?.replace(/\u001b\[[0-9;]*m/g, '') });
    }
    for (const child of suite.suites || []) walk(child);
  };
  walk(source);
  return { passed: tests.filter(test => test.status === 'passed').length, total: tests.length, failures: tests.filter(test => test.status !== 'passed') };
}
const suites = {
  preview: regressions('frontend-playwright-results.json'),
  connected: regressions('phase1-browser-results.json'),
};
const rows = after.results.map(row => {
  const previous = before.results.find(old => old.id === row.id && old.width === row.width);
  const images = {};
  for (const [stage, entry] of [['before', previous], ['after', row]]) {
    const buffer = readFileSync(entry.screenshot);
    images[stage] = { path: `${stage}/${row.id}-${row.width}.png`, width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20), sha256: createHash('sha256').update(buffer).digest('hex') };
  }
  return { id: row.id, page: row.page, width: row.width, before: previous, after: row, images };
});
const manifest = {
  recordedAt: new Date().toISOString(),
  scope: 'Presentation-only follow-up. No backend/client API code, routes, state hooks, permissions, stored data or phase gate changed.',
  phaseNote: '11 total phases (0–10). This follow-up advances none. The current Phase 10 local report records Phases 0–9 delivered locally and LP-40 complete, with final release/hosting gates still deferred; older status counters remain inconsistent and were not edited.',
  coverage: '45 default connected landlord page/viewport states on the existing synthetic Phase 6 account; no response rewriting in this main audit. Supplemental short-label/room/address scenarios explicitly rewrite GET response display fields in the browser only and intercept domain POSTs. Other roles and workflows are covered only to the extent of the existing test runs, which include failures reported below. No claim of exhaustive verification of every possible record or data state.',
  counts: { beforePassed: rows.filter(row => row.before.pass).length, afterPassed: rows.filter(row => row.after.pass).length, total: rows.length },
  sources: 'docs/implementation/phase-0/requirements.csv and backlog.csv: PROP-001/005/007/009 (LP-16/17), TEN-001 (LP-18/19/20), LEASE-001 (LP-21/22/23), BILL-010 (LP-25/26/27), MOVE-001/007/008 (LP-24/32), ACC-004 (LP-14). These checks do not advance original integrated requirement acceptance.',
  files, causes, suites,
  verification: {
    typecheck: 'npm run typecheck: passed',
    unit: 'npm test: 30/30 passed',
    whitespace: 'git diff --check on changed files: passed',
    lint: 'npm run lint attempted: missing script; no linter configured or installed in the project. Not passed.',
    boundary: boundary.results,
    dropdownInventoriesMatched: boundary.dropdowns.length,
    interactions: interactions.results,
    focusedReruns: [
      'Only the existing property-selection assertion in leases.spec.ts was updated: the requested non-interactive Selected label replaces the old Viewing button. No existing tests were otherwise edited by this pass.',
      'Focused rerun of two lease tests and the mobile property test: linked renewal passed; lease creation stopped at an existing ambiguous Create lease locator; mobile geometry failed and prompted the Ownership fix.',
      'After the Ownership fix, the original mobile property editing/archive/accessibility test passed: 1/1 (14.1 seconds). The linked-renewal test had already passed its focused rerun.',
      'The initial full suites were 16/17 preview and 36/45 connected. Seven connected cases still have unresolved latest failures (two badge-case assertions, three ambiguous add/create locators, a duplicate Add tenant locator and co-owner navigation). The preview CSV test still expects the menu item as a standalone button. Do not treat these suites as fully passing.',
    ],
  },
  limitations: [
    'Dropdown values and ordering are unchanged. Move-out labels use the lease rows already loaded on the page; a row excluded by a lease-list filter can fall back to its existing resource label/payment metadata. Always-rich labels independent of filtering would require another data source or retained metadata and are outside the zero-API/zero-state-change constraint.',
    'Long native selected-option text has a fully visible companion below the Lease control. Native dropdown behavior remains unchanged.',
    'The duplicated Leases card remains on Move-outs by explicit request; Create lease is secondary there. Removing the duplicate is a product/flow change and was not performed.',
    'The reported source labels “Apartment A201 2 2” and “2st Floor” were not present in the audited synthetic portfolio. They are retained as user-reported data-quality findings, not claimed as independently reproduced, and were not corrected.',
    'Cancelled leases can be offered: FinanceWorkspace maps every lease resource with no eligibility filter, and cancelling a draft changes leases.state without retiring its protected resource. The dropdown preserves this existing behavior and visibly labels Cancelled when that state is supplied. Filtering these options is a functional change; backend acceptance was not altered or asserted.',
    'The co-owner browser test times out seeking landlord navigation after changing account context. Its routing/role behavior was left untouched and remains a suspected pre-existing logic/test-assumption issue.',
  ],
  rows,
};
writeFileSync(resolve(root, 'REPORT.json'), JSON.stringify(manifest, null, 2) + '\n');
const distinct = [...new Map(rows.map(row => [row.id, row.page])).entries()];
const matrix = distinct.map(([id, page]) => `<tr><th>${html(page)}</th>${[1366, 1024, 390].map(width => {
  const row = rows.find(row => row.id === id && row.width === width);
  return `<td><a href="before/${id}-${width}.png">${row.before.pass ? 'PASS' : 'FAIL'}</a> → <a href="after/${id}-${width}.png">${row.after.pass ? 'PASS' : 'FAIL'}</a></td>`;
}).join('')}<td>${html(causes[id] || 'No failure detected in the captured state at any of the three viewports.')}</td></tr>`).join('');
const document = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Layout audit evidence</title>
<style>body{font:15px/1.5 system-ui;margin:24px;color:#172c36;background:#f6f8fa}main{max-width:1500px;margin:auto}h1,h2{line-height:1.2}section{background:white;border:1px solid #dce4e8;padding:20px;border-radius:10px;margin:18px 0}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:10px;border:1px solid #dce4e8;vertical-align:top}a{color:#076b60}label{display:inline-block;margin:8px}select{font:inherit;padding:8px}#comparison{display:grid;grid-template-columns:1fr 1fr;gap:16px}figure{margin:0;min-width:0}img{max-width:100%;height:auto;border:1px solid #dce4e8}pre{white-space:pre-wrap;overflow-wrap:anywhere}li{margin-bottom:8px}@media(max-width:760px){#comparison{grid-template-columns:1fr}.matrix{overflow-x:auto}}</style>
<main><h1>Presentation layout audit</h1><p>${html(manifest.counts.beforePassed)}/45 before → <strong>${html(manifest.counts.afterPassed)}/45 after</strong>. 90 full-page Chromium screenshots. Viewport widths: 1366, 1024, 390px.</p>
<p>${html(manifest.scope)}</p><p>${html(manifest.coverage)}</p>
<section><h2>Per-page results and root causes</h2><p>Each status links to the original full-resolution screenshot.</p><div class="matrix"><table><thead><tr><th>Page</th><th>1366px before → after</th><th>1024px before → after</th><th>390px before → after</th><th>Root cause / disposition</th></tr></thead><tbody>${matrix}</tbody></table></div></section>
<section><h2>Before / after comparison</h2><label>Page <select id="page">${distinct.map(([id, page]) => `<option value="${id}" ${id === 'properties' ? 'selected' : ''}>${html(page)}</option>`).join('')}</select></label><label>Viewport <select id="width"><option>1366</option><option>1024</option><option>390</option></select></label><div id="comparison"><figure><figcaption>Before</figcaption><a id="before-link"><img id="before-image" alt="Before screenshot"></a></figure><figure><figcaption>After</figcaption><a id="after-link"><img id="after-image" alt="After screenshot"></a></figure></div><pre id="measurements"></pre></section>
<section><h2>Additional states and interaction proof</h2><p>Representative short-name rows measured ${html(interactions.results[0].details.height)}px at 1366px, with identical action-button top coordinates. Room display shows 2 baths and 2.5 baths; address display deduplicates Kampala without changing raw form values.</p><ul>${[1366,1024,390].map(width => `<li>${width}px: <a href="interactions/properties-${width}.png">Representative Properties</a> · <a href="interactions/move-outs-${width}.png">Populated Move-out closure</a></li>`).join('')}</ul><p>Ownership tab at 390px: <a href="ownership-before.png">Before (504px document)</a> · <a href="ownership-after.png">After (390px document)</a>. The original mobile edit/archive/accessibility test passes after this fix.</p><p>${interactions.results.length} supplemental assertions passed; domain submissions were intercepted and their unchanged payloads verified. <a href="interactions/results.json">Interaction measurements and commands</a>.</p></section>
<section><h2>Validation and remaining test failures</h2><ul><li>Type-check passed; 30/30 frontend unit tests passed; whitespace check passed.</li><li>AST guard passed for hooks, handlers, validation, client calls and option values; all 45 runtime dropdown inventories matched.</li><li>Lint: missing npm script; not passed.</li><li>Initial preview browser suite: ${suites.preview.passed}/${suites.preview.total}. Initial connected browser suite: ${suites.connected.passed}/${suites.connected.total}. Focused reruns are recorded below; these suites are not fully green.</li></ul><ul>${manifest.verification.focusedReruns.map(line => `<li>${html(line)}</li>`).join('')}</ul><details><summary>Initial regression errors (retained, not suppressed)</summary>${Object.entries(suites).map(([name,suite])=>`<h3>${html(name)}</h3>${suite.failures.map(test=>`<details><summary>${html(test.file+':'+test.line+' '+test.title)}</summary><pre>${html(test.error||test.status)}</pre></details>`).join('')}`).join('')}</details></section>
<section><h2>Unchanged behavior, limitations and suspected data/logic issues</h2><ul>${manifest.limitations.map(line=>`<li>${html(line)}</li>`).join('')}</ul></section>
<section><h2>Files changed by this pass</h2><p>Pre-existing uncommitted changes in other files were preserved.</p><ul>${files.map(file=>`<li><a href="${html(relative(root, resolve(file)).replaceAll('\\','/'))}">${html(file)}</a></li>`).join('')}</ul><p>Generated screenshots, private sessions, reports and comparison data stay under ignored .cache/layout-audit. No credentials are embedded in this report.</p><p>Rerun from the repository root:</p><pre>node scripts/ui/layout-audit.mjs after\nnode scripts/ui/layout-interactions.mjs\nnode scripts/ui/presentation-boundary.mjs\nnode scripts/ui/layout-report.mjs</pre><p>${html(manifest.sources)}</p><p>${html(manifest.phaseNote)}</p><p><a href="REPORT.json">Complete machine-readable report and image dimensions/checksums</a> · <a href="before/results.json">Before measurements</a> · <a href="after/results.json">After measurements</a> · <a href="presentation-boundary.json">Presentation boundary proof</a></p></section></main>
<script>const rows=${JSON.stringify(rows.map(({id,width,images,before,after})=>({id,width,images,before:{document:before.document,cardFailures:before.cardOverflow.length,controlFailures:before.clippedControls.length,tallRows:before.tallRows.length,desktopTableScroll:before.desktopTableScroll.length},after:{document:after.document,cardFailures:after.cardOverflow.length,controlFailures:after.clippedControls.length,tallRows:after.tallRows.length,desktopTableScroll:after.desktopTableScroll.length}}))).replaceAll('<','\\u003c')};function update(){const row=rows.find(row=>row.id===document.querySelector('#page').value&&row.width===Number(document.querySelector('#width').value));for(const stage of ['before','after']){document.querySelector('#'+stage+'-image').src=row.images[stage].path;document.querySelector('#'+stage+'-link').href=row.images[stage].path;}document.querySelector('#measurements').textContent=JSON.stringify({before:row.before,after:row.after,imageDimensions:{before:row.images.before.width+'×'+row.images.before.height,after:row.images.after.width+'×'+row.images.after.height}},null,2);}document.querySelectorAll('select').forEach(el=>el.addEventListener('change',update));update();</script></html>`;
new Function(document.match(/<script>([\s\S]*)<\/script>/)[1]);
let links = 0;
for (const [, target] of document.matchAll(/(?:href|src)="([^"]+)"/g)) {
  if (target.startsWith('#') || target.startsWith('http')) continue;
  if (!existsSync(resolve(root, target))) throw Error('Missing report artifact: ' + target);
  links++;
}
writeFileSync(resolve(root, 'REPORT.html'), document);
console.log(`Wrote .cache/layout-audit/REPORT.html and REPORT.json; viewer script and ${links} artifact links verified.`);
