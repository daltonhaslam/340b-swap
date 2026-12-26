// AI-access surface: robots.txt, llms.txt, sitemap, JSON-LD and the per-state hospital tables.
// Unit tests run on fixtures; the "built site" tests read docs/ (run `node build.mjs` first).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseHTML } from 'linkedom';
import { serve } from '../e2e/serve.mjs';

const root = (p) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const { document, Node } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.document = document;
globalThis.Node = Node;
const { decode } = await import('../src/js/data.js');
const { renderStatement } = await import('../src/js/statement.js');
const { SITE, CSV_PATH, NOT_IN_ESTIMATE } = await import('../src/js/site.js');
const { stateList, renderStatePages, cell } = await import('../src/js/states.js');
const { robotsTxt, sitemapXml, llmsTxt } = await import('../src/js/discovery.js');

const RAW = JSON.parse(readFileSync(root('web/src/data/swap.json'), 'utf8'));
const real = decode(RAW);
const TEMPLATE = readFileSync(root('web/src/state-shell.html'), 'utf8');
const pages = (data) => renderStatePages(data, { shell: TEMPLATE, css: '/state/site.css', preload: '', vaInit: '/state/va-init.js' });
const dom = (html) => parseHTML(html).document;
const ldBlocks = (html) => [...dom(html).querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent));

// A fixture with hostile names and missing numbers.
const NASTY = 'St. Mary’s & "Ascension" Hôpital <b>';
const fixture = decode({
  meta: RAW.meta,
  cols: RAW.cols,
  rows: [
    ['999991', NASTY, "O'Fallon", 'VA', 1000000, 900000, -80000, 50000, -20000, 0, 0.3, 0.2, 0.4, 0.9, '340b', 'DSH', '', 0, 1, null],
    ['999992', 'Zed Hospital', 'Roanoke', 'VA', null, null, null, null, null, null, 0, 0, 0, 0.9, 'none', '', '', 0, 0, null],
    ['999993', 'Alpha Hospital', 'Boise', 'ID', 5000000, 5400000, 0, 400000, 0, 0, 0, 0, 0, 0.9, 'exempt', '', '', 0, 0, null],
  ],
});

test('robots.txt is exactly the shared shape', () => {
  assert.equal(robotsTxt(), `User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=yes\nAllow: /\n\nSitemap: ${SITE.url}/sitemap.xml\n`);
});

test('state list: every state with hospitals, sorted by name, hospitals sorted by name', () => {
  const list = stateList(fixture);
  assert.deepEqual(list.map((s) => s.st), ['ID', 'VA']);   // Idaho before Virginia
  assert.deepEqual(list[1].hospitals.map((x) => x.ccn), ['999991', '999992']);
});

test('hostile names are escaped, never markup, and every ld+json block parses', () => {
  const out = pages(fixture);
  const va = out.find((p) => p.path === 'state/va/index.html').html;
  assert.ok(!va.includes('<b>'), 'raw tag leaked');
  const d = dom(va);
  assert.equal(d.querySelectorAll('main b').length, 0);
  assert.equal(d.querySelector('a[href="/#999991"]').textContent, NASTY);
  for (const p of out) {
    const blocks = ldBlocks(p.html);
    assert.ok(blocks.length >= 1, p.path);
  }
});

test('missing numbers show the no-data mark, never NaN, undefined or a fake 0', () => {
  const va = pages(fixture).find((p) => p.path === 'state/va/index.html').html;
  const row = [...dom(va).querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes('999992'));
  const tds = [...row.querySelectorAll('td')].map((td) => td.textContent);
  assert.deepEqual(tds.slice(3), ['—', '—', '—', '—']);
  assert.ok(!/NaN|undefined|null/.test(va.replace(/application\/ld\+json[\s\S]*?<\/script>/, '')));
  assert.equal(cell(null, 100), '—');
  assert.equal(cell(undefined, 100), '—');
  assert.equal(cell(NaN, 100), '—');
});

test('rendering is deterministic', () => {
  assert.deepEqual(pages(real), pages(real));
});

test('state page cells match the hospital statement for real hospitals', () => {
  for (const ccn of ['010001', '050454', '010005']) {
    const x = real.byCcn.get(ccn);
    assert.ok(x, ccn);
    const st = renderStatement(x, real);
    const amts = [...st.querySelectorAll('.st-row:not(.st-colhead) .st-amt')].map((e) => e.textContent);   // cut, gain, off, other, net
    const pcts = [...st.querySelectorAll('.st-row:not(.st-colhead) .st-pct')].map((e) => e.textContent);
    const page = pages(real).find((p) => p.path === `state/${x.st.toLowerCase()}/index.html`).html;
    const tr = [...dom(page).querySelectorAll('tbody tr')].find((r) => r.querySelector('td').textContent === ccn);
    const tds = [...tr.querySelectorAll('td')].map((td) => td.textContent);
    assert.equal(tds[3], `${amts[4]} (${pcts[4]})`, `${ccn} net`);
    assert.equal(tds[4], `${amts[0]} (${pcts[0]})`, `${ccn} cut`);
    assert.equal(tds[5], `${amts[1]} (${pcts[1]})`, `${ccn} raise`);
    assert.equal(tds[6], `${amts[2]} (${pcts[2]})`, `${ccn} offset`);
  }
});

test('pinned formatted values for a real hospital', () => {
  const x = real.byCcn.get('010001');   // Southeast Health Medical Center, Dothan AL
  assert.equal(cell(x.net, x.m), '−⁠$2.5 million (−⁠5.9%)');
  assert.equal(cell(x.cut, x.m), '−⁠$3.8 million (−⁠9.1%)');
  assert.equal(cell(x.gain, x.m), '+$2.3 million (+5.4%)');
  assert.equal(cell(x.off, x.m), '−⁠$789,000 (−⁠1.9%)');
});

// ---- the built site ----
const built = existsSync(root('docs/llms.txt'));
const read = (p) => readFileSync(root(`docs/${p}`), 'utf8');

test('built: robots.txt, sitemap, state pages', { skip: !built && 'run node build.mjs first' }, () => {
  assert.equal(read('robots.txt'), robotsTxt());
  const sm = read('sitemap.xml');
  const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const list = stateList(real);
  assert.deepEqual(locs, [`${SITE.url}/`, `${SITE.url}/state/`, ...list.map((s) => `${SITE.url}/state/${s.st.toLowerCase()}/`)]);
  for (const s of list) {
    const html = read(`state/${s.st.toLowerCase()}/index.html`);
    const d = dom(html);
    assert.equal(d.querySelector('link[rel=canonical]').getAttribute('href'), `${SITE.url}/state/${s.st.toLowerCase()}/`);
    assert.equal(d.querySelectorAll('tbody tr').length, s.hospitals.length, s.st);
    assert.ok(d.querySelector('table caption'));
    assert.ok(d.querySelectorAll('thead th[scope="col"]').length >= 7);
    assert.ok(d.querySelector(`a[href="${CSV_PATH}"]`));
    assert.ok(d.querySelector('a[href^="https://paidandpenalized.org"]'), 'footer P&P link kept');
    for (const sc of d.querySelectorAll('script')) assert.equal(sc.getAttribute('type'), sc.getAttribute('src') ? null : 'application/ld+json');
    const [ld] = ldBlocks(html);
    assert.equal(ld['@type'], 'Dataset');
    assert.equal(ld.url, `${SITE.url}/state/${s.st.toLowerCase()}/`);
  }
  assert.ok(existsSync(root('docs/state/index.html')));
});

test('built: home JSON-LD parses and the script CSP is untouched by it', { skip: !built && 'run node build.mjs first' }, () => {
  const html = read('index.html');
  const [ld] = ldBlocks(html);
  const types = ld['@graph'].map((n) => n['@type']);
  assert.deepEqual(types, ['WebSite', 'Dataset']);
  assert.equal(ld['@graph'][0].creator.name, 'Dalton Haslam');
  const vercel = JSON.parse(readFileSync(root('vercel.json'), 'utf8'));
  const csp = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
  assert.match(csp, /script-src 'self' 'sha256-[A-Za-z0-9+/=]+';/);
});

test('built: llms.txt has the required parts and every same-site link resolves', { skip: !built && 'run node build.mjs first' }, async () => {
  const txt = read('llms.txt');
  assert.equal(txt, llmsTxt(real));
  assert.match(txt, /^# The 340B Swap\n\n> /);
  assert.match(txt, /How to cite: The 340B Swap, Dalton Haslam, MD, MBA, https:\/\/340b-swap\.vercel\.app, data CY 2027/);
  assert.match(txt, /Not affiliated with or endorsed by CMS/);
  assert.match(txt, /legal, financial or investment advice/);
  assert.match(txt, /^## /m);
  const links = [...txt.matchAll(/\]\((https?:[^)]+)\)/g)].map((m) => m[1]);
  assert.ok(links.some((l) => l.endsWith(CSV_PATH)));
  assert.ok(links.includes(`${SITE.url}/state/`));
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const l of links.filter((u) => u.startsWith(SITE.url))) {
      const res = await fetch(base + l.slice(SITE.url.length));
      assert.equal(res.status, 200, l);
    }
  } finally { server.close(); }
});

test('state pages link one shared same-origin stylesheet instead of inlining CSS', () => {
  const html = readFileSync(root('docs/state/va/index.html'), 'utf8');
  assert.ok(!html.includes('<style'), 'inline CSS');
  const href = dom(html).querySelector('link[rel="stylesheet"]').getAttribute('href');
  assert.match(href, /^\/state\/site\.[0-9a-f]{10}\.css$/);
  assert.ok(existsSync(root(`docs${href}`)));
});

test('every state page loads the query/hash-stripping script before the insights script', () => {
  const states = pages(real);
  for (const p of states) {
    const scripts = [...dom(p.html).querySelectorAll('script[src]')].map((s) => s.getAttribute('src'));
    const va = scripts.findIndex((s) => /^\/state\/va-init\./.test(s) || s === '/state/va-init.js');
    const ins = scripts.indexOf('/_vercel/insights/script.js');
    assert.ok(va >= 0 && ins > va, p.path);
  }
  const built = readFileSync(root('docs/state/va/index.html'), 'utf8');
  const src = dom(built).querySelector('script[src^="/state/va-init."]').getAttribute('src');
  assert.match(readFileSync(root(`docs${src}`), 'utf8'), /beforeSend/);
});

test('who is not in the estimate: the wording matches the hospitals in the data', () => {
  // Children's (xx33xx), critical access (xx13xx) and Maryland (21xxxx) provider numbers are absent...
  assert.deepEqual(real.hospitals.filter((x) => /^(..33|..13|21)/.test(x.ccn)).map((x) => x.ccn), []);
  // ...but hospitals with "cancer" or "children's" in their name are paid the usual way and are listed, so the wording must say which kind is out.
  assert.ok(real.hospitals.some((x) => /cancer/i.test(x.name)));
  assert.match(NOT_IN_ESTIMATE, /^Medicare-designated children’s and cancer hospitals/);
});
