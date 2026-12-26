// The whole page as DOM. Runs at build time (prerender, so the text reads without JavaScript) and again in the browser,
// where main.js mounts the interactive pieces into the slots.
import { h } from './dom.js';
import { money, count, pct, stateName } from './format.js';
import { NOT_IN_ESTIMATE, SITE, AS_OF, DISCLAIMER, RULE, FEEDBACK, CSV_PATH, HRSA, HCRIS } from './site.js';
import { ledger, groupBars, raiseBar, stateTable } from './charts.js';

const pi = (p) => h('span', { class: 'cite' }, `(final rule, p. ${p})`);
const a = (href, text) => h('a', { href }, text);

// The frame shared by the home page and the per-state pages. `home` is where the name links: the page's own top, or the home page.
export function renderTopbar({ home = '#top', search = true } = {}) {
  return h('header', { class: 'topbar' },
    h('a', { class: 'brand', href: home }, SITE.name),
    search ? h('search', { id: 'find-slot', class: 'find' }) : null,
    h('p', { class: 'byline' }, 'Built by ', a(SITE.linkedin, SITE.byline)));
}

export function renderFooter() {
  return h('footer', { class: 'foot' },
    h('div', { class: 'col' },
      h('p', null, DISCLAIMER),
      h('p', null, 'Built with Claude Code. Every figure is public federal data or a labeled estimate from it.'),
      h('p', null, 'Also by the same author: ', a(SITE.sister.url, SITE.sister.name), ', on how Medicare pays and penalizes hospitals.'),
      h('p', { class: 'foot-links' }, a(SITE.repo, 'Code and data on GitHub'), a(FEEDBACK, 'Send feedback or a correction'),
        a(CSV_PATH, 'Download every hospital (CSV)'))));
}

export function renderPage(data) {
  const T = data.totals;
  const C = data.meta.constants;
  const ch = data.meta.checks;
  const F = data.meta.fit;
  const capPct = Math.round(100 * C.cap);
  const nGroups = Object.keys(data.meta.table112).length;
  const G = T.groups;
  const p340 = G.in340;
  const backTo340 = Math.round(100 * p340.raiseShare);
  const outOf340 = -(p340.cut + p340.gain);

  const { in340: r340, exempt: rSch, proprietary: rProp } = G;
  const states = T.states;
  const nameList = (xs) => xs.map((s) => stateName(s.st)).join(', ').replace(/, ([^,]*)$/, ' and $1');

  const topbar = renderTopbar();

  const step = (mode, id, ...kids) => h('div', { class: 'step', 'data-mode': mode, id }, h('div', { class: 'step-in' }, ...kids));
  const story = h('section', { class: 'story', id: 'top', 'aria-label': 'The swap, hospital by hospital' },
    h('div', { class: 'field', id: 'field' },
      h('p', { class: 'nojs' }, `CMS expects ${count(T.losers)} of ${count(T.n)} hospitals to get less in 2027 and ${count(T.gainers)} to get more. `
        + 'The moving dot field needs JavaScript; every number is also in the text and the download below.')),
    h('div', { class: 'steps' },
      step('swarm', 'step-1',
        h('p', { class: 'kicker' }, `Medicare outpatient payments, 2027. As of ${AS_OF}.`),
        h('h1', { id: 'h1' }, 'On January 1, Medicare moves ', h('span', { class: 'nowrap' }, '$4.65 billion'), ' between hospitals.'),
        h('p', { class: 'dek' }, 'It will pay much less for drugs hospitals buy at the 340B discount, and spend the savings paying every hospital in its outpatient '
          + 'payment system 7.5% more for everything else. Each dot is one hospital, placed by how much CMS expects its outpatient payments to change.'),
        h('div', { class: 'counts' },
          h('p', { class: 'cnt neg' }, h('strong', null, count(T.losers)), ' hospitals get less'),
          h('p', { class: 'cnt pos' }, h('strong', null, count(T.gainers)), ' get more')),
        h('p', { class: 'note' }, `CMS’s estimate of every 2027 change to outpatient (OPPS) payments. ${NOT_IN_ESTIMATE} Scroll, or find a hospital above.`)),
      step('rows', 'step-2',
        h('h2', null, 'Nearly every loss is in one row'),
        h('p', null, `Sort the same dots by kind of hospital. The top row is the ${count(r340.n)} hospitals that were in 340B during 2025, `
          + `the year of claims CMS modeled. ${count(r340.losers)} of them get less, and as a group their payments change ${pct(r340.pct)}.`),
        h('p', null, `For-profit hospitals can’t join 340B. The ${count(rProp.n)} here take no drug cut, keep the whole raise and land together near ${pct(rProp.pct, { digits: 0 })}. `
          + (rSch.losers === 0 ? `Rural sole community hospitals are exempt from the cut, so all ${count(rSch.n)} gain.`
            : `Rural sole community hospitals are exempt from the cut; ${count(rSch.n - rSch.losers)} of ${count(rSch.n)} gain.`))),
      step('scatter', 'step-3',
        h('h2', null, 'One number decides most hospitals'),
        h('p', null, `A hospital loses 32 cents of each 340B drug dollar and gains 7.5 cents on each of its other dollars. If all its drugs are 340B, `
          + `those cancel when 340B drugs are ${Math.round(100 * T.breakeven)}% of its outpatient payments. By this model, `
          + `${count(data.hospitals.filter((x) => x.b > T.breakeven).length)} of the ${count(p340.n)} 340B hospitals are past that line.`),
        h('p', null, 'Move the rate. ASP minus 33.4% is what CMS’s 2026 survey of hospitals’ drug costs found and what it proposed in July; '
          + 'it settled on 28%, built from 340B ceiling prices ', pi('630, 634'), '.'),
        h('div', { id: 'rate-slot' })),
      step('states', 'step-4',
        h('h2', null, 'State by state'),
        h('p', null, `Each strip is one state’s hospitals, the ones that get less first, ranked by CMS’s estimate of every 2027 change. Hospitals in `
          + `${nameList(states.slice(0, 3))} lose the most as a share of their payments; ${nameList(states.slice(-3).reverse())} gain the most, `
          + (['AK', 'HI'].every((st) => states.slice(-3).some((s) => s.st === st)) ? 'Alaska and Hawaii partly from a new cost-of-living adjustment.' : 'counting every change, not just 340B.')),
        stateTable(data)),
      step('swarm', 'step-5',
        h('h2', null, 'Find a hospital'),
        h('p', null, 'Search by name, city or CCN in the bar at the top, or tap any dot. Each hospital’s statement splits CMS’s number into the '
          + 'drug cut, the raise, the remedy offset and everything else.'),
        h('button', { type: 'button', class: 'btn', id: 'focus-find' }, 'Search for a hospital'))));

  const drawer = h('aside', { class: 'drawer', id: 'drawer', hidden: true, 'aria-labelledby': 'st-name' },
    h('button', { type: 'button', class: 'drawer-close', id: 'drawer-close', 'aria-label': 'Close the hospital statement' }, '×'),
    h('div', { id: 'statement-slot' }));

  const how = h('section', { class: 'sec', id: 'how', 'aria-labelledby': 'how-h' },
    h('div', { class: 'col' },
      h('h2', { id: 'how-h' }, 'Where the $4.65 billion comes from, and where it goes'),
      h('p', null, 'Hospitals that serve many low-income patients can join the federal 340B program and buy outpatient drugs at deep discounts. '
        + 'Medicare has paid the same rate for those drugs at every hospital, whatever the hospital paid: the drug’s average sales price (ASP) plus 6%.'),
      h('p', null, 'From January 1, 2027, Medicare pays ASP minus 28% for drugs a hospital bought through 340B. That is 32% less per dose. '
        + 'CMS estimates the cut at $4.65 billion in a year, counting patients’ copays ', pi('1213'), '. The law requires these changes '
        + 'to be budget neutral, so the same $4.65 billion goes back out as a 7.5% raise on everything that isn’t a separately paid drug, '
        + 'at every hospital paid this way ', pi('11, 110, 1213'), '.')),
    h('div', { class: 'wide' }, ledger(data)),
    h('div', { class: 'col' },
      h('p', null, 'Three groups don’t take the drug cut: rural sole community hospitals, children’s hospitals and cancer hospitals ', pi('661'), '. '
        + 'Vaccines, new drugs still on pass-through status and qualifying non-opioid pain drugs are exempt too ', pi('650'), '. '
        + 'Every hospital in the outpatient payment system gets the raise.'),
      h('p', null, 'A second, smaller cut rides along. From 2018 to 2022 Medicare paid 340B drugs at ASP minus 22.5%, raised everything else to '
        + 'match, and lost in the Supreme Court (', h('i', null, 'American Hospital Association v. Becerra'), ', 2022). It repaid the 340B '
        + 'hospitals about $9 billion (CMS’s 2023 remedy file, Addendum AAA), then started taking back the $7.8 billion CMS says '
        + 'everything else had been overpaid ', pi('523'), '. '
        + 'That “remedy offset” was 0.5% a year. In 2027 it becomes 2 points off the payment update, until the money is recovered, '
        + 'which CMS expects in 2031 ', pi('552'), '. It applies to almost every hospital that billed Medicare before 2018, 340B or not.')));

  const who = h('section', { class: 'sec', id: 'who', 'aria-labelledby': 'who-h' },
    h('div', { class: 'col' },
      h('h2', { id: 'who-h' }, 'CMS’s own numbers, by group'),
      h('p', null, 'CMS’s own estimate, by hospital group, before any modeling here. For-profit hospitals can’t join 340B, so as a group they take '
        + 'almost no drug cut and keep nearly all the raise. Large teaching hospitals and those with the most low-income patients lose the most.')),
    h('div', { class: 'wide' }, groupBars(data)),
    h('div', { class: 'col' },
      h('p', null, `The money doesn’t travel as far as it looks. By this model, ${backTo340}% of the raise goes to 340B hospitals themselves, `
        + `because they also do a lot of non-drug work. Net, about ${money(outOf340, { digits: 1 })} leaves today’s 340B hospitals for everyone else, `
        + `and ${count(p340.losers)} of ${count(p340.n)} of them come out behind.`)),
    h('div', { class: 'wide' }, raiseBar(data)),
    h('div', { class: 'col' },
      h('p', null, `The losses are concentrated. Fifty hospitals carry ${Math.round(100 * T.top50LossShare)}% of all the dollars lost. `
        + 'The gains are spread thin across thousands.')));

  const changed = h('section', { class: 'sec', id: 'changed', 'aria-labelledby': 'cg-h' },
    h('div', { class: 'col' },
      h('h2', { id: 'cg-h' }, 'What the comment period changed'),
      h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-labelledby': 'cg-h' }, h('table', { class: 'data-table compare' },
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, ''), h('th', { scope: 'col' }, 'July proposal'), h('th', { scope: 'col' }, 'November final'))),
        h('tbody', null,
          h('tr', null, h('th', { scope: 'row' }, '340B drug rate'), h('td', null, 'ASP − 33.4%'), h('td', null, 'ASP − 28%')),
          h('tr', null, h('th', { scope: 'row' }, 'Drug cut'), h('td', null, '$4.85 billion'), h('td', null, '$4.65 billion')),
          h('tr', null, h('th', { scope: 'row' }, 'Raise on everything else'), h('td', null, '8.44%'), h('td', null, '7.5%')),
          h('tr', null, h('th', { scope: 'row' }, 'Remedy offset'), h('td', null, '3 points'), h('td', null, '2 points'))))),
      h('p', null, `Comparing CMS’s two hospital files, ${count(ch.flipped_to_gain)} hospitals went from losing under the proposal to gaining `
        + `under the final rule, and ${count(ch.flipped_to_loss)} went the other way. Each hospital’s proposed figure is on its statement.`),
      h('p', { class: 'small' }, 'Sources: final rule pp. 105–106, 634, 681–682, 1213; proposed and final hospital impact files.')));

  const sides = h('section', { class: 'sec', id: 'sides', 'aria-labelledby': 'sd-h' },
    h('div', { class: 'col' },
      h('h2', { id: 'sd-h' }, 'The argument, in each side’s words'),
      h('p', null, 'Quoted from the final rule, which summarizes thousands of public comments and answers them.')),
    h('div', { class: 'wide sides' },
      h('div', { class: 'side' },
        h('h3', null, 'Hospitals and their groups'),
        h('blockquote', null, h('p', null, '“340B status is not a relevant characteristic.”'), h('footer', null, 'Commenters on CMS’s authority to pay 340B hospitals differently, p. 624')),
        h('blockquote', null, h('p', null, 'The cuts “would threaten their ability to continue providing services.”'), h('footer', null, 'Commenters, p. 613')),
        h('blockquote', null, h('p', null, 'Patients’ out-of-pocket burden is “redistributed, not decreased.”'), h('footer', null, 'Commenters on copays, p. 653')),
        h('p', null, 'They also argued the survey drew too few responses to count as a “large sample of hospitals” under the statute (p. 578).')),
      h('div', { class: 'side' },
        h('h3', null, 'CMS'),
        h('blockquote', null, h('p', null, '“The nearly 40 percent discrepancy … is so drastic and obvious it needs to be addressed immediately.”'), h('footer', null, 'p. 681')),
        h('blockquote', null, h('p', null, '“[T]he purpose of the 340B Payment Policy is not to replace the 340B Program.”'), h('footer', null, 'p. 684')),
        h('blockquote', null, h('p', null, 'The offset “is not a penalty on hospitals.”'), h('footer', null, 'On the remedy offset, p. 546')),
        h('p', null, 'CMS also notes patients pay 20% of the drug rate, so their copays on 340B drugs fall, by about $1.1 billion in 2027 (p. 656). '
          + 'Copays on other services rise with the raise.'))),
    h('div', { class: 'col' },
      h('p', null, 'CMS built the new rate from 340B ceiling prices and checked it against a survey of hospitals’ drug costs it ran from January '
        + 'to April 2026 (pp. 634, 650). A survey is the step the Supreme Court said was missing in 2022 (p. 523). Of the 4,494 hospitals '
        + 'surveyed, 43.6% answered, some only to decline; 29.8% reported drug costs (23.1% of 340B hospitals) (p. 574). CMS puts that rate at '
        + '41.4% after merging subunits with their parent hospitals and dropping those with no sign of using the surveyed drugs (p. 578). Lawsuits over the new cut, if any, '
        + `aren’t reflected here; this page is current as of ${AS_OF}.`)));

  const methods = h('section', { class: 'sec methods', id: 'methods', 'aria-labelledby': 'mt-h' },
    h('div', { class: 'col' },
      h('h2', { id: 'mt-h' }, 'How this was built'),
      h('h3', null, 'What is CMS’s, and what is modeled'),
      h('p', null, 'Each hospital’s total change is CMS’s: its estimated 2026 and 2027 outpatient payments from the final rule’s hospital impact file, '
        + 'simulated from 2025 claims, Medicare and patient copays together. CMS doesn’t publish how much of each hospital’s total is 340B drugs. '
        + 'So the split is modeled here, and the last line, everything else, is whatever is left of CMS’s total. The parts always add up to CMS’s number.'),
      h('ul', null,
        h('li', null, h('strong', null, 'Drug share. '), 'From each hospital’s latest cost report (HCRIS, worksheet D part V): its Medicare outpatient drug '
          + 'charges as a share, c, of all its Medicare outpatient charges. A drug charge dollar and any other charge dollar don’t pay the same, so c '
          + `becomes a payment share through one national factor, ρ = ${F.rho}, applied to the odds: ρc ÷ (ρc + 1 − c). ρ is the value that brings `
          + `the model closest to CMS’s published 340B results for the ${nGroups} hospital groups in Table 112. Hospitals with no cost report get the median share.`),
        h('li', null, h('strong', null, '340B drug share. '), 'Two estimates. The first works back from CMS’s total: what 340B share leaves CMS’s number '
          + 'once the raise, the offset and the rule’s typical other changes are counted. “Typical” is the median of what is left of CMS’s number at '
          + `hospitals with no 340B drug cut and over $1 million in payments: ${pct(100 * F.everything_else, { sign: false })} of 2026 payments. The second is the hospital’s own `
          + '340B history: what Medicare withheld from it in 2021 under the old cut, from CMS’s 2023 remedy file, grown to today’s volume. Each is held '
          + `between 0 and ${capPct}% of the hospital’s payments, the two are blended 3 to 1, and the blend is scaled (by ${F.kappa.toFixed(2)}) so `
          + 'the national cut equals CMS’s $4.65 billion. A statement’s range runs between the two scaled estimates. Only hospitals in 340B during 2025 get a drug cut.'),
        h('li', null, h('strong', null, 'Two guards. '), 'A hospital’s drugs are never less than its 340B drugs: where the 340B share comes out above '
          + `the cost-report drug share, the drug share is raised to match, which shrinks that hospital’s raise. That happens at ${count(ch.floor_hospitals)} `
          + `hospitals and takes ${money(ch.floor_raise_removed)} off the national raise; without it, the raise check below would read `
          + `${Math.round(ch.raise_vs_cut_pct_no_floor)}% of the cut, not ${Math.round(ch.nondrug_raise_vs_cut_pct)}%. And no share goes above ${capPct}% of `
          + `payments, since some non-drug services always remain. One of the two estimates hits that cap at ${count(ch.cap_hospitals)} hospitals `
          + `(the history one at ${count(ch.cap_on_history)}), so their statements show a range topping out near `
          + `${Math.round(100 * Math.min(F.kappa, 1) * C.cap)}%. At `
          + `${count(ch.implied_zero)} of the ${count(ch.candidates)} hospitals in 340B, the first estimate is 0 (CMS’s number leaves no room for a cut), `
          + 'so any cut there comes from history alone, at a quarter weight.'),
        h('li', null, h('strong', null, 'Offset. '), 'CMS’s Addendum R lists who pays it. Its size is the ratio of the two 2027 conversion factors, '
          + `$${C.cf2027Offset.toFixed(3)} to $${C.cf2027.toFixed(3)}, applied the way CMS’s estimate applies it: to the hospital’s whole 2027 payment. `
          + 'CMS says the offset “reduces overall provider payment by 2.0 percent” for the hospitals that pay it ', pi('1216'), '. Table 112’s '
          + 'column 8, the offset by group, ranges from 0.0 to −2.0% and is −2.0% for the most drug-heavy groups (pp. 1223–26). '
          + 'In actual claims the offset applies only to non-drug services (Addendum A), so for '
          + 'drug-heavy hospitals the real offset is somewhat smaller than CMS’s estimate implies.'),
        h('li', null, h('strong', null, 'Who counts as 340B. '), 'A hospital with an HRSA 340B registration in force at any time in 2025, the year of '
          + 'claims CMS simulated. Hospitals that joined in 2026 have no cut in CMS’s numbers, though they will in 2027; their statements say so.'),
        h('li', null, h('strong', null, 'For-profit. '), `CMS’s file codes ${count(ch.forprofit_cms_coded)} hospitals for-profit`
          + (ch.forprofit_cms_coded === ch.forprofit_table112 ? ', Table 112’s count. ' : ` (Table 112: ${count(ch.forprofit_table112)}). `)
          + `This site’s for-profit group is the ${count(rProp.n)} of them that are neither rural sole community hospitals (${count(ch.forprofit_exempt)}) `
          + `nor registered with HRSA’s 340B program in 2025 or now (${count(ch.forprofit_hrsa)}, likely after a change of ownership). ${count(ch.forprofit_with_cut)} of those `
          + `${count(ch.forprofit_hrsa)} carry a modeled drug cut.`),
        h('li', null, h('strong', null, 'Percents. '), 'Payments are kept to the cent, as CMS’s file has them, so a hospital paid a few hundred dollars '
          + 'a year shows CMS’s exact percent.')),
      h('h3', null, 'How it was checked'),
      h('ul', null,
        h('li', null, `CMS publishes the 340B effect for ${nGroups} hospital groups (Table 112, column 4). Added up the same way, `
          + `the model matches them within ${ch.table112_rms_points.toFixed(2)} percentage points on average.`),
        h('li', null, `The modeled raise totals ${money(ch.nondrug_raise_total)}, ${Math.round(ch.nondrug_raise_vs_cut_pct)}% of the $4.65 billion cut, `
          + 'without being fitted to it. Budget neutrality says they should match.'),
        h('li', null, `The modeled offset totals ${money(-ch.offset_total)} for ${count(ch.offset_hospitals)} hospitals, without being fitted. `
          + 'CMS projects about $1.6 billion (p. 1208).'),
        h('li', null, 'What is left over (everything else) is spread about the same for 340B hospitals as for the rest, centered between 2% and 3%, near the 2.3% update.')),
      h('h3', null, 'Limits'),
      h('ul', null,
        h('li', null, 'A single hospital’s split can be off, most of all for hospitals whose two estimates disagree; its statement shows the range. '
          + 'The total is CMS’s and isn’t a forecast of what the hospital will actually be paid.'),
        h('li', null, 'Cost reports are a year or two old, and 340B participation is HRSA’s list on Nov. 5, 2026. Some cost reports look '
          + `incomplete: ${count(ch.low_drug_share)} hospitals paid over ${money(C.lowDrugPay, { digits: 0 })} report drug charges under `
          + `${Math.round(100 * C.lowDrugShare)}% of their outpatient charges, `
          + 'which understates their drug share and overstates their raise.'),
        h('li', null, 'Off-campus departments paid under the physician fee schedule also take the 340B cut, without a raise; CMS puts that at '
          + '$800 million, counting patients’ copays as the $4.65 billion does ($640 million from Medicare and $160 million in copays, pp. 668, 688), '
          + 'and it isn’t in the hospital file.')),
      h('p', null, h('a', { href: CSV_PATH, download: '' }, `Download all ${count(T.n)} hospitals (CSV)`),
        '. The code, the pinned list of source files and the model are on ', a(SITE.repo, 'GitHub'),
        '. Spot something wrong? ', a(FEEDBACK, 'Tell me'), '.'),
      h('h3', null, 'Sources'),
      h('ul', { class: 'sources' },
        h('li', null, a(RULE.pi, RULE.title), ', public-inspection copy, Nov. 4, 2026. Page numbers above refer to it.'),
        h('li', null, a(RULE.page, 'CMS-1850-FC supporting files'), ': the hospital impact file and Addendum R.'),
        h('li', null, a('https://www.cms.gov/medicare/payment/prospective-payment-systems/hospital-outpatient/regulations-notices/cms-1850-p', 'CMS-1850-P'), ': the proposed rule’s hospital impact file.'),
        h('li', null, a('https://www.cms.gov/medicare/payment/prospective-payment-systems/hospital-outpatient/regulations-notices/cms-1793-f', 'CMS-1793-F'), ' (2023 340B remedy), Addenda AAA and BBB.'),
        h('li', null, a(HRSA, 'HRSA 340B OPAIS'), ' covered-entity export, Nov. 5, 2026.'),
        h('li', null, a(HCRIS, 'CMS HCRIS'), ' hospital cost reports, FY 2023–2025.'))));

  const footer = renderFooter();

  return h('div', { class: 'page' }, topbar, h('main', { id: 'main' }, story, h('div', { class: 'after' }, how, who, changed, sides, methods)), drawer, footer);
}

