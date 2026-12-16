// Unit tests for the data layer and the statement text, run in Node (linkedom supplies the DOM). A hospital whose CMS
// estimate is missing (null 2026 or 2027 payment) must never read as a loss or as $0: its net is null, it is left out of
// every sum, and its statement says CMS gives no estimate.
import { parseHTML } from 'linkedom';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { document, Node } = parseHTML('<!doctype html><html><body></body></html>');
globalThis.document = document;
globalThis.Node = Node;
const { decode, whatIf } = await import('../src/js/data.js');
const { verdict, renderStatement } = await import('../src/js/statement.js');

const raw = JSON.parse(readFileSync(new URL('../src/data/swap.json', import.meta.url)));
const col = (name) => raw.cols.indexOf(name);
const variant = (patch) => {
  const rows = raw.rows.map((r) => r.slice());
  for (const [i, p] of Object.entries(patch)) for (const [c, v] of Object.entries(p)) rows[i][col(c)] = v;
  return decode({ ...raw, rows });
};
const clean = decode(raw);
let failed = 0;
const test = (name, fn) => { try { fn(); console.log(`ok   ${name}`); } catch (e) { failed += 1; console.log(`FAIL ${name}\n     ${e.message.split('\n')[0]}`); } };

test('today\'s data: no hospital has a null net', () => {
  assert.ok(clean.hospitals.every((x) => typeof x.net === 'number' && Number.isFinite(x.netPct)));
});
test('decode: n null gives net null, not -m', () => {
  const x = variant({ 0: { n: null } }).hospitals[0];
  assert.equal(x.net, null);
  assert.equal(x.netPct, null);
});
test('decode: m null gives net null', () => {
  const x = variant({ 0: { m: null } }).hospitals[0];
  assert.equal(x.net, null);
  assert.equal(x.netPct, null);
});
test('decode: both null gives net null, not 0', () => {
  const x = variant({ 0: { m: null, n: null } }).hospitals[0];
  assert.equal(x.net, null);
  assert.equal(x.netPct, null);
});
test('totals leave a null-net hospital out of every sum and count', () => {
  const d = variant({ 0: { n: null } });
  const x0 = clean.hospitals[0];
  // Payments carry cents, so sums are floats: equal to the cent.
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} vs ${b}`);
  const T = d.totals, T0 = clean.totals;
  near(T.m, T0.m - x0.m);
  near(T.net, T0.net - x0.net);
  assert.equal(T.gainers + T.losers, T0.gainers + T0.losers - 1);
  const g = x0.group;
  near(T.groups[g].m, T0.groups[g].m - x0.m);
  near(T.groups[g].net, T0.groups[g].net - x0.net);
  assert.ok(Number.isFinite(T.groups[g].pct) && Number.isFinite(T.top50LossShare));
  const s = T.states.find((s) => s.st === x0.st), s0 = T0.states.find((s) => s.st === x0.st);
  near(s.m, s0.m - x0.m);
  near(s.net, s0.net - x0.net);
  assert.ok(Number.isFinite(s.pct) && s.pct === s.pct);
  assert.ok(T.states.every((s) => Number.isFinite(s.pct)));
});
test('a state whose every hospital is null stays finite', () => {
  const st = raw.rows[0][col('st')];
  const patch = {};
  raw.rows.forEach((r, i) => { if (r[col('st')] === st) patch[i] = { n: null }; });
  const d = variant(patch);
  const s = d.totals.states.find((s) => s.st === st);
  assert.equal(s.m, 0);
  assert.equal(s.net, 0);
  assert.ok(Number.isFinite(s.pct));
});
test('whatIf returns null for a null-net hospital and the same numbers otherwise', () => {
  const d = variant({ 0: { n: null } });
  const a = whatIf(d, 0.33), b = whatIf(clean, 0.33);
  assert.equal(a[0], null);
  assert.deepEqual(a.slice(1), b.slice(1));
});
test('statement text for a null-net hospital says CMS gives no estimate, with no fake dollars', () => {
  const d = variant({ 0: { n: null } });
  const x = d.hospitals[0];
  assert.match(verdict(x), /CMS gives no estimate/);
  const text = renderStatement(x, d).textContent;
  assert.match(text, /CMS gives no estimate/);
  assert.ok(!/[\u2212+]\u2060?\$/.test(text), 'no signed dollar figure');
  assert.ok(!/NaN|null|undefined/.test(text), text);
});
test('statement for a normal hospital is unchanged in kind (still shows the total row)', () => {
  const text = renderStatement(clean.hospitals[0], clean).textContent;
  assert.match(text, /CMS’s estimate of the change/);
  assert.ok(!/CMS gives no estimate/.test(text));
});
process.exit(failed ? 1 : 0);
