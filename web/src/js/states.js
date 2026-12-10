// One page per state at /state/<xx>/, plus /state/: every hospital in a table, readable without JavaScript.
// Same data, same formatting as the hospital statement (statement.js), so a number reads the same in both places.
import { h } from './dom.js';
import { money, pct, count, stateName } from './format.js';
import { SITE, RULE, AS_OF, CSV_PATH } from './site.js';
import { renderTopbar, renderFooter } from './page.js';
import { attr, jsonLd, stateLd, stateUrl } from './discovery.js';

// The site has no no-data mark of its own (every figure it shows exists); an em dash is the stand-in.
export const NO_DATA = '—';

// A dollar change as the statement prints it ("−$2.5 million"), with its share of 2026 payments in parentheses.
export function cell(v, m) {
  if (v == null || !Number.isFinite(v)) return NO_DATA;
  const share = m != null && Number.isFinite(m) && m > 0 ? ` (${pct((100 * v) / m)})` : '';
  return `${money(v, { sign: true })}${share}`;
}

// The statement's own labels for each line.
const COLS = [
  ['CCN', 'Hospital', 'City'].map((t) => [t]),
  [
    ['CMS’s estimate of the change', (x) => (x.n == null || x.m == null ? null : x.n - x.m)],
    ['340B drugs paid at ASP − 28%, not ASP + 6%', (x) => x.cut],
    ['Everything that isn’t a separately paid drug, paid 7.5% more', (x) => x.gain],
    ['340B remedy offset: 2 points off the 2027 update', (x) => x.off],
  ],
].flat();

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function stateList(data) {
  const by = new Map();
  for (const x of data.hospitals) {
    if (!by.has(x.st)) by.set(x.st, []);
    by.get(x.st).push(x);
  }
  return [...by].map(([st, hs]) => ({ st, name: stateName(st), hospitals: hs.sort((a, b) => byText(a.name, b.name) || byText(a.ccn, b.ccn)) }))
    .sort((a, b) => byText(a.name, b.name));
}

const link = (href, text) => h('a', { href }, text);
const links = () => h('p', { class: 'state-links' }, link('/', '← Interactive view'), ' · ', link('/state/', 'All states'), ' · ', link(CSV_PATH, 'Download every hospital (CSV)'));
const source = `Data: ${RULE.title}, hospital impact file, as of ${AS_OF}. The total change is CMS’s; the split into drug cut, raise and offset is this site’s model.`;

const tableWrap = (labelId, table) => h('div', { class: 'wide' },
  h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-labelledby': labelId }, table));

function stateMain(s) {
  const rows = s.hospitals.map((x) => h('tr', null,
    h('td', null, x.ccn),
    h('td', null, link(`/#${x.ccn}`, x.name)),
    h('td', null, x.city),
    COLS.slice(3).map(([, f]) => h('td', { class: 'num' }, cell(f(x), x.m)))));
  return [
    h('div', { class: 'col' },
      h('h1', { id: 'state-h' }, `${s.name}: Medicare’s 2027 340B swap, hospital by hospital`),
      h('p', null, 'On Jan. 1, 2027, Medicare cuts payments for 340B drugs and pays every hospital 7.5% more for everything else. '
        + `Each row is one hospital in ${s.name}: CMS’s estimate of its 2027 outpatient payment change, and the parts of it.`),
      h('p', { class: 'small' }, source),
      links()),
    tableWrap('state-h', h('table', { class: 'data-table state-table' },
      h('caption', null, `${s.name}: ${count(s.hospitals.length)} hospitals, dollars and share of 2026 payments`),
      h('thead', null, h('tr', null, COLS.map(([t]) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, rows))),
    h('div', { class: 'col' },
      h('p', { class: 'small' }, 'Dollars are Medicare payments plus patient copays, simulated by CMS from 2025 claims. Critical access and Maryland hospitals '
        + 'are paid another way and aren’t in CMS’s estimate. Select a hospital for its full statement.')),
  ];
}

function indexMain(list, data) {
  const T = data.totals;
  const by = new Map(T.states.map((s) => [s.st, s]));
  const rows = list.map((s) => {
    const t = by.get(s.st);
    return h('tr', null,
      h('td', null, link(`/state/${s.st.toLowerCase()}/`, s.name)),
      h('td', { class: 'num' }, count(s.hospitals.length)),
      h('td', { class: 'num' }, count(t.losers)),
      h('td', { class: 'num' }, cell(t.net, t.m)));
  });
  return [
    h('div', { class: 'col' },
      h('h1', { id: 'state-h' }, 'Medicare’s 2027 340B swap, state by state'),
      h('p', null, `Pick a state for a table of every hospital in it. ${count(T.n)} hospitals in all.`),
      h('p', { class: 'small' }, source),
      links()),
    tableWrap('state-h', h('table', { class: 'data-table state-table' },
      h('caption', null, 'States, hospitals and CMS’s estimate of the 2027 change in their outpatient payments'),
      h('thead', null, h('tr', null, ['State', 'Hospitals', 'Getting less', 'CMS’s estimate of the change'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, rows))),
  ];
}

// -> [{ path, html }] for docs/: the index and one page per state, in a fixed order.
export function renderStatePages(data, { shell, css, preload, vaInit }) {
  const list = stateList(data);
  const page = (path, url, title, desc, ld, main) => {
    const body = h('div', { class: 'page state-page' }, renderTopbar({ home: '/', search: false }), h('main', { id: 'main' }, main), renderFooter()).outerHTML;
    const vals = { TITLE: attr(title), DESC: attr(desc), URL: url, ORIGIN: SITE.url, PRELOAD: preload, CSS: css, VAINIT: vaInit, JSONLD: jsonLd(ld), BODY: body };
    return { path, html: shell.replace(/%([A-Z]+)%/g, (m, k) => (k in vals ? vals[k] : m)) };
  };
  const out = [page('state/index.html', `${SITE.url}/state/`, `${SITE.name}, state by state`,
    `Every hospital in each state: CMS's estimate of its 2027 outpatient payment change from the 340B cut and the 7.5% raise.`,
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: `${SITE.name}, state by state`, url: `${SITE.url}/state/`, creator: { '@type': 'Person', name: 'Dalton Haslam' } },
    indexMain(list, data))];
  for (const s of list) {
    out.push(page(`state/${s.st.toLowerCase()}/index.html`, stateUrl(s.st), `${s.name}: the 340B Swap, hospital by hospital`,
      `CMS's estimate of the 2027 outpatient payment change for ${count(s.hospitals.length)} hospitals in ${s.name}, with the 340B drug cut, the raise and the remedy offset.`,
      stateLd(s.name, s.st, s.hospitals.length), stateMain(s)));
  }
  return out;
}
