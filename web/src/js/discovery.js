// What crawlers and agents read: robots.txt, sitemap.xml, llms.txt and JSON-LD. Built from the same data and constants as the pages.
import { SITE, RULE, HRSA, HCRIS, CSV_PATH, DISCLAIMER, AS_OF, AS_OF_ISO, LICENSE, DATA_YEAR } from './site.js';
import { money, pct, count } from './format.js';

export const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// JSON for an inline <script type="application/ld+json">: `<` escaped so a name can never close the tag.
export const jsonLd = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

export const stateUrl = (st) => `${SITE.url}/state/${st.toLowerCase()}/`;

export function robotsTxt() {
  return `User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=yes\nAllow: /\n\nSitemap: ${SITE.url}/sitemap.xml\n`;
}

// `paths` are absolute URLs, in the order to list them.
export function sitemapXml(urls) {
  const rows = urls.map((u) => `  <url><loc>${xml(u)}</loc><lastmod>${AS_OF_ISO}</lastmod></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows}\n</urlset>\n`;
}

const creator = { '@type': 'Person', name: 'Dalton Haslam', url: SITE.linkedin };
const download = { '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: `${SITE.url}${CSV_PATH}` };

const dataset = (name, description, url) => ({
  '@type': 'Dataset', name, description, url, creator, isBasedOn: RULE.page, temporalCoverage: '2027', license: LICENSE, distribution: [download],
});

export function homeLd(description, n) {
  return { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebSite', name: SITE.name, url: `${SITE.url}/`, description, creator },
    dataset(`${SITE.name}: CMS's 2027 payment change for ${count(n)} hospitals`,
      'CMS’s estimate of each hospital’s 2027 outpatient payment change, split by this site’s model into the 340B drug cut, the non-drug raise and the remedy offset.',
      `${SITE.url}/`),
  ] };
}

export function stateLd(name, st, n) {
  return { '@context': 'https://schema.org', ...dataset(`${name}: ${SITE.name}, hospital by hospital`,
    `CMS’s estimate of the 2027 outpatient payment change for each of ${count(n)} hospitals in ${name}, with this site’s model of the 340B drug cut, the non-drug raise and the remedy offset.`,
    stateUrl(st)) };
}

export function llmsTxt(data) {
  const C = data.meta.constants;
  const n = data.totals.n;
  const L = (title, url, note) => `- [${title}](${url}): ${note}`;
  return [
    `# ${SITE.name}`,
    '',
    `> On Jan. 1, 2027, Medicare pays ${Math.round(100 * C.cut)}% less for drugs hospitals buy through the 340B program and spends the ${money(C.targetCut)} `
      + `it saves on a ${pct(100 * C.gain, { sign: false })} raise for everything else. This site shows CMS’s estimate of the 2027 outpatient payment change for ${count(n)} hospitals `
      + `(data ${DATA_YEAR}, as of ${AS_OF}) and a model of how each hospital’s change splits into the drug cut, the raise and the remedy offset.`,
    '',
    '## Pages',
    L(SITE.name, `${SITE.url}/`, 'the interactive page: search any hospital for its statement; open one directly with /#<CCN>.'),
    L('State index', `${SITE.url}/state/`, 'one page per state, each a table of every hospital in it.'),
    '',
    '## Data',
    L('All hospitals (CSV)', `${SITE.url}${CSV_PATH}`, 'every hospital: CMS’s 2026 and 2027 estimates and the modeled split.'),
    '',
    '## Primary sources',
    L(RULE.title, RULE.pi, 'public-inspection copy.'),
    L('CMS-1850-FC supporting files', RULE.page, 'the hospital impact file and Addendum R.'),
    L('HRSA 340B OPAIS', HRSA, 'covered-entity registrations.'),
    L('CMS HCRIS cost reports', HCRIS, 'hospital cost reports behind the drug-share model.'),
    '',
    '## Use and limits',
    `- How to cite: ${SITE.name}, Dalton Haslam, MD, MBA, ${SITE.url}, data ${DATA_YEAR}`,
    `- ${DISCLAIMER}`,
    `- Source code and pipeline: ${SITE.repo}`,
    '',
  ].join('\n');
}
