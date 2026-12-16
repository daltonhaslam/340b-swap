"""Build the site's data from pipeline/derived/: fit the model, check it against CMS's own numbers, write the outputs.

Outputs:
  web/src/data/swap.json   everything the page needs
  docs/data/340b-swap-cy2027-hospitals.csv   the per-hospital table, for readers to download
  pipeline/out/checks.txt  the checks, human-readable (also checks.json)
Run: python3 -I pipeline/build_data.py
"""
import csv
import json
import statistics
import sys
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
from swap import model  # noqa: E402
from swap.table112 import TABLE, groups  # noqa: E402

DER = HERE / 'derived'
# Cost reports that look incomplete: a hospital paid over LOW_DRUG_PAY reporting drug charges under LOW_DRUG_SHARE.
LOW_DRUG_PAY, LOW_DRUG_SHARE = 5e6, 0.02
HISTORY_WEIGHT = 0.75  # weight on the implied estimate; see methods (precision-weighted, both sources' error measured)
RHO_GRID = [round(0.80 + 0.05 * i, 2) for i in range(25)]

# CCN digits 1-2 -> state, for rows without a cost report (CMS State Operations Manual, ch. 2, 2779A1).
CCN_STATE = {
    '01': 'AL', '02': 'AK', '03': 'AZ', '04': 'AR', '05': 'CA', '06': 'CO', '07': 'CT', '08': 'DE', '09': 'DC', '10': 'FL',
    '11': 'GA', '12': 'HI', '13': 'ID', '14': 'IL', '15': 'IN', '16': 'IA', '17': 'KS', '18': 'KY', '19': 'LA', '20': 'ME',
    '21': 'MD', '22': 'MA', '23': 'MI', '24': 'MN', '25': 'MS', '26': 'MO', '27': 'MT', '28': 'NE', '29': 'NV', '30': 'NH',
    '31': 'NJ', '32': 'NM', '33': 'NY', '34': 'NC', '35': 'ND', '36': 'OH', '37': 'OK', '38': 'OR', '39': 'PA', '40': 'PR',
    '41': 'RI', '42': 'SC', '43': 'SD', '44': 'TN', '45': 'TX', '46': 'UT', '47': 'VT', '49': 'VA', '50': 'WA', '51': 'WV',
    '52': 'WI', '53': 'WY', '55': 'CA', '67': 'TX', '68': 'FL',
}



def read(name):
    with open(DER / name, newline='', encoding='utf-8') as f:
        return list(csv.DictReader(f))


CLAIMS_YEAR = ('2025-01-01', '2025-12-31')  # CMS modeled CY 2027 from CY 2025 claims (PI p. 1206)
CUT_STARTS = '2027-01-01'


def export_date():
    """The OPAIS export's date, from its pinned file name (340B_CoveredEntityJson_Daily_YYYYMMDD_...)."""
    import re
    name = next(s['file'] for s in json.loads((HERE / 'sources.json').read_text(encoding='utf-8')) if s['name'] == 'opais')
    d = re.search(r'_(\d{8})_', name).group(1)
    return '%s-%s-%s' % (d[:4], d[4:6], d[6:])


EXPORT_DATE = export_date()

# Acronyms CMS's file title-cases ("Nyu Langone"); restored when they stand as whole words.
ACRONYMS = {'Nyu', 'Ucsf', 'Ucla', 'Upmc', 'Uab', 'Unc', 'Osf', 'Musc', 'Vcu', 'Ut', 'Uc', 'Ssm', 'Chi', 'Hca', 'Lds', 'Uams',
            'Ohsu', 'Uci', 'Ucsd', 'Ucd', 'Usa', 'Ii', 'Iii', 'Iv', 'Va', 'Mlk', 'Wvu', 'Ou', 'Ku', 'Psl', 'Hshs'}


def tidy_name(name):
    words = name.split(' ')
    return ' '.join(w.upper() if w in ACRONYMS else w for w in words)


def overlaps(r, lo, hi):
    """Was this OPAIS registration in force at any time from lo to hi (ISO dates)? A termination date is the first day
    out, so a registration ending 2025-01-01 was never in force in 2025."""
    start = r['start_date'] or '0000'
    end = r['termination_date'] or '9999'
    return start <= hi and end > lo


def since_year(records):
    """First year of the unbroken run of registrations that ends in today's participating one (gaps under 32 days)."""
    rs = sorted((r for r in records if r['start_date']), key=lambda r: r['start_date'])
    now = [i for i, r in enumerate(rs) if r['participating'] == 'TRUE']
    if not now:
        return ''
    first = rs[now[0]]['start_date']
    for r in reversed(rs[:now[0]]):  # walk back through earlier registrations while each ends within a month of the next
        end = r['termination_date']
        if not end or (date.fromisoformat(first) - date.fromisoformat(end)).days >= 32:
            break
        first = r['start_date']
    return first[:4]


def load():
    final = [r for r in read('impacts_final.csv') if r['cmhc'] == 'N']
    proposed = {r['ccn']: r for r in read('impacts_proposed.csv') if r['cmhc'] == 'N'}
    offset = {r['ccn'] for r in read('addendum_r.csv')}
    aaa = {r['ccn']: r for r in read('remedy_aaa.csv')}
    hc = {r['ccn']: r for r in read('hcris_part_b.csv')}
    ops = {}
    for r in read('opais_hospitals.csv'):
        ops.setdefault(r['ccn'], []).append(r)
    shares = [float(h['drug_charges']) / float(h['total_charges']) for h in hc.values() if float(h['total_charges']) > 0]
    median_share = statistics.median(shares)
    out = []
    for r in final:
        c = r['ccn']
        h = hc.get(c)
        cs = float(h['drug_charges']) / float(h['total_charges']) if h and float(h['total_charges']) > 0 else None
        recs = ops.get(c, [])
        # In 340B when the cut starts: a participating registration not ending by 2027-01-01, or one scheduled to begin
        # (participating FALSE, starting after the export, no end date yet).
        now = [x for x in recs if overlaps(x, CUT_STARTS, CUT_STARTS)
               and (x['participating'] == 'TRUE' or (x['start_date'] > EXPORT_DATE and not x['termination_date']))]
        scheduled_only = bool(now) and not any(x['participating'] == 'TRUE' for x in now)
        in_2025 = any(overlaps(x, *CLAIMS_YEAR) for x in recs)
        a = aaa.get(c)
        rural_sch = r['rural_sch'] == '1'
        # 340B in the claims CMS modeled: an OPAIS registration in force during 2025. That outranks the impact file's
        # ownership code, which can be stale after a sale (a for-profit can't be a 340B hospital).
        candidate = in_2025 and not rural_sch
        p = proposed.get(c)
        cur = min(now, key=lambda x: x['start_date']) if now else None
        out.append(dict(
            r, name=tidy_name(r['name']), m=float(r['pay_2026']), n=float(r['pay_2027']), offset=c in offset,
            charge_share=cs if cs is not None else median_share, has_cost_report=cs is not None,
            aaa_2021=float(a['y2021']) if a else 0.0, aaa_total=float(a['total']) if a else 0.0,
            participating=bool(now), in_2025=in_2025, scheduled=scheduled_only, op_type=cur['entity_type'] if cur else '',
            op_start=since_year(recs) if now else '', candidate=candidate,
            city=h['city'] if h else '', state=(h['state'] if h and h['state'] else CCN_STATE.get(c[:2], '')),
            p_net=(float(p['pay_2027']) / float(p['pay_2026']) - 1) if p and float(p['pay_2026']) > 0 else None,
        ))
    return out


def status(h):
    if h['rural_sch'] == '1':
        return 'exempt'          # rural SCHs (and EACHs) are excepted from the drug cut (PI p. 1212)
    if h['participating'] and h['in_2025']:
        return '340b'            # HRSA OPAIS: in 340B during CMS's 2025 claims year and on 2027-01-01
    if h['participating']:
        return 'new'             # in 340B on 2027-01-01 but not in 2025: CMS's estimate has no cut for it, the real 2027 will
    if h['in_2025']:
        return 'left'            # in 340B during 2025, not on 2027-01-01: CMS's estimate still carries the cut
    if h['ownership'] == '2':
        return 'proprietary'     # for-profit hospitals can't be 340B covered entities
    if h['aaa_total'] > 0:
        return 'history'         # 340B drug claims in 2018-2022 (CMS-1793-F), not since
    return 'none'


def fit_all(hosps):
    best = None
    for rho in RHO_GRID:
        res, scal = model.fit([dict(h) for h in hosps], rho, HISTORY_WEIGHT)
        err, _ = model.score(res, TABLE, groups)
        if best is None or err < best[0]:
            best = (err, rho, res, scal)
    err, rho, res, scal = best
    return res, dict(scal, score=err)


def pct(a, b):
    return 100 * a / b if b else 0.0


def main():
    hosps = load()
    res, scal = fit_all(hosps)
    err, table_rows = model.score(res, TABLE, groups)
    M = sum(r['m'] for r in res)
    N = sum(r['n'] for r in res)
    cut = sum(r['cut'] for r in res)
    gain = sum(r['gain'] for r in res)
    off = sum(r['off'] for r in res)
    gainers = sum(1 for r in res if r['n'] > r['m'])
    losers = sum(1 for r in res if r['n'] < r['m'])
    cand = [r for r in res if r['candidate'] and r['m'] > 1e6]
    noncand = [r for r in res if not r['candidate'] and r['m'] > 1e6]
    q = lambda xs: [round(100 * v, 1) for v in statistics.quantiles(xs, n=10)]
    resid_c = q([r['other'] / r['m'] for r in cand])
    resid_n = q([r['other'] / r['m'] for r in noncand])
    # Break-even: the 340B drug share at which the cut equals the raise, for a hospital whose drugs are all 340B.
    breakeven = model.GAIN / (model.GAIN + model.CUT)
    worst = max(table_rows, key=lambda x: abs(x[2] - x[3]))
    cands = [r for r in res if r['candidate']]
    fp = [r for r in res if r['ownership'] == '2']  # CMS's ownership code: for-profit
    floor_removed = sum(r['floor_raise_removed'] for r in res)
    checks = {
        'hospitals': len(res), 'cms_hospitals_table112': TABLE['ALL'][0],
        'pay_2026': M, 'pay_2027': N, 'net': N - M, 'net_pct': pct(N - M, M),
        'gainers': gainers, 'losers': losers, 'unchanged': len(res) - gainers - losers,
        'drug_cut_total': cut, 'drug_cut_target': -model.TARGET_CUT,
        'nondrug_raise_total': gain,
        'nondrug_raise_vs_cut_pct': pct(gain, -cut),
        'offset_total': off, 'offset_cms_estimate': -model.TARGET_OFFSET,
        'offset_hospitals': sum(1 for r in res if r['offset']), 'offset_cms_count_all_providers': 3322,
        'fit': scal, 'table112_rms_points': err, 'table112_worst_group': worst,
        'residual_deciles_340b_pct': resid_c, 'residual_deciles_other_pct': resid_n,
        'breakeven_share': breakeven,
        'status_counts': {s: sum(1 for r in res if status(r) == s) for s in ('340b', 'new', 'left', 'history', 'exempt', 'proprietary', 'none')},
        'no_cost_report': sum(1 for r in res if not r['has_cost_report']),
        'flipped_to_gain': sum(1 for r in res if r['p_net'] is not None and r['p_net'] < 0 and r['n'] > r['m']),
        'flipped_to_loss': sum(1 for r in res if r['p_net'] is not None and r['p_net'] >= 0 and r['n'] < r['m']),
        # Where the model's guards bind (model.fit, step 3): the floor lifts total drugs to the 340B drugs, the cap holds
        # either at 95%. The raise the floor removes is the raise the cost-report share alone would have given.
        'floor_hospitals': sum(1 for r in res if r['floor_raise_removed'] > 0),
        'floor_raise_removed': floor_removed,
        'raise_vs_cut_pct_no_floor': pct(gain + floor_removed, -cut),
        'cap_hospitals': sum(1 for r in res if r['capped']),
        'cap_on_history': sum(1 for r in res if r['capped'] and r['_hist'] is not None and r['_hist'] >= model.CAP),
        # Cost reports that look incomplete: a sizable hospital reporting almost no drug charges.
        'low_drug_share': sum(1 for r in res
                              if r['has_cost_report'] and r['m'] > LOW_DRUG_PAY and r['charge_share'] < LOW_DRUG_SHARE),
        'implied_zero': sum(1 for r in cands if r['_imp'] <= 0),
        'candidates': len(cands),
        # CMS codes ownership; Table 112 counts its own proprietary row. Some CMS-coded for-profits are in 340B (HRSA
        # lists a DSH registration for them, likely after an ownership change), so they are 340B hospitals here.
        'forprofit_cms_coded': len(fp),
        'forprofit_exempt': sum(1 for r in fp if status(r) == 'exempt'),
        'forprofit_hrsa': sum(1 for r in fp if status(r) in ('340b', 'left', 'new')),  # registered in 2025 or now
        'forprofit_table112': TABLE['PROP'][0],
        'forprofit_with_cut': sum(1 for r in fp if r['cut'] < 0),
    }
    (HERE / 'out').mkdir(exist_ok=True)
    (HERE / 'out' / 'checks.json').write_text(json.dumps(checks, indent=2, default=str) + '\n', encoding='utf-8')
    lines = [
        'CY 2027 OPPS 340B swap: model checks',
        '',
        'Hospitals: %d (Table 112: %d)' % (len(res), TABLE['ALL'][0]),
        'CMS net, all hospitals: $%.2fB -> $%.2fB (%+.2f%%); %d gain, %d lose' % (M / 1e9, N / 1e9, pct(N - M, M), gainers, losers),
        '',
        'Fit: rho %.2f, history weight %.2f, everything-else median %.2f%%, growth 2021->claims %.2f, kappa %.3f'
        % (scal['rho'], scal['weight'], 100 * scal['everything_else'], scal['growth'], scal['kappa']),
        'Table 112 col 4, %d groups: weighted RMS gap %.2f points; worst %s (model %.2f vs CMS %.1f)'
        % (len(table_rows), err, worst[0], worst[2], worst[3]),
        '',
        'Drug cut total: $%.2fB (pinned to CMS $4.65B)' % (cut / 1e9),
        'Non-drug raise total: $%.2fB (budget neutral would equal the cut: %.0f%% of it; not fitted)' % (gain / 1e9, pct(gain, -cut)),
        'Remedy offset total: $%.2fB on %d hospitals (CMS: about $%.1fB, PI p. 1208; not fitted)'
        % (off / 1e9, checks['offset_hospitals'], model.TARGET_OFFSET / 1e9),
        '',
        'Everything-else residual deciles, %% of 2026 payments:',
        '  340B candidates: %s' % resid_c,
        '  everyone else:   %s' % resid_n,
        '',
        'Status: %s' % checks['status_counts'],
        'No cost report (median drug share used): %d' % checks['no_cost_report'],
        'Break-even 340B drug share (all drugs 340B): %.1f%%' % (100 * breakeven),
        'Floor (total drugs >= 340B drugs) binds for %d hospitals, removing $%.0fM of raise; cap (95%%) binds on an estimate for %d'
        % (checks['floor_hospitals'], checks['floor_raise_removed'] / 1e6, checks['cap_hospitals']),
        'Implied 340B share of 0: %d of %d candidates' % (checks['implied_zero'], checks['candidates']),
        'Cost report drug charges under %.0f%% at hospitals paid over $%.0fM: %d'
        % (100 * LOW_DRUG_SHARE, LOW_DRUG_PAY / 1e6, checks['low_drug_share']),
        'For-profit (CMS ownership code): %d (Table 112: %d); %d rural SCH, %d on HRSA\'s 340B list, %d with a modeled cut'
        % (checks['forprofit_cms_coded'], TABLE['PROP'][0], checks['forprofit_exempt'], checks['forprofit_hrsa'],
           checks['forprofit_with_cut']),
        '',
        'Table 112 column 4, model vs CMS:',
    ] + ['  %-10s n=%-5d model %6.2f  CMS %5.1f' % r for r in sorted(table_rows)]
    (HERE / 'out' / 'checks.txt').write_text('\n'.join(lines) + '\n', encoding='utf-8')
    print('\n'.join(lines[:22]))
    write_site(res, scal, checks)


def cents(x):
    """Dollars to the cent, as CMS's impact file carries them: a hospital paid $96 a year keeps its exact percent."""
    v = round(x, 2)
    return int(v) if v == int(v) else v


# Every published column: (name in swap.json, name in the download CSV or None, value). One list, so the JSON and the CSV
# can't drift apart.
COLUMNS = [
    ('ccn', 'ccn', lambda r: r['ccn']),
    ('name', 'name', lambda r: r['name']),
    ('city', 'city', lambda r: r['city']),
    ('st', 'state', lambda r: r['state']),
    ('m', 'cms_est_2026_opps_payment', lambda r: cents(r['m'])),
    ('n', 'cms_est_2027_opps_payment', lambda r: cents(r['n'])),
    ('cut', 'modeled_340b_drug_cut', lambda r: cents(r['cut'])),
    ('gain', 'modeled_nondrug_raise', lambda r: cents(r['gain'])),
    ('off', 'modeled_remedy_offset', lambda r: cents(r['off'])),
    ('other', 'everything_else', lambda r: cents(r['other'])),
    ('b', 'modeled_340b_drug_share', lambda r: round(r['b'], 3)),
    ('bLo', 'modeled_340b_drug_share_low', lambda r: round(r['b_lo'], 3)),
    ('bHi', 'modeled_340b_drug_share_high', lambda r: round(r['b_hi'], 3)),
    ('s', None, lambda r: round(r['s'], 3)),
    ('status', 'status', status),
    ('opType', 'hrsa_entity_type', lambda r: r['op_type'] if r['participating'] else ''),
    ('opStart', None, lambda r: r['op_start'][:4] if r['op_start'] else ''),
    ('opSched', None, lambda r: 1 if r['scheduled'] else 0),
    ('offset', 'on_addendum_r', lambda r: 1 if r['offset'] else 0),
    ('pNet', 'proposed_rule_net_pct', lambda r: None if r['p_net'] is None else round(100 * r['p_net'], 2)),
]
# The checks the page quotes.
PAGE_CHECKS = ('hospitals', 'table112_rms_points', 'nondrug_raise_total', 'nondrug_raise_vs_cut_pct', 'offset_total',
               'offset_hospitals', 'flipped_to_gain', 'flipped_to_loss', 'floor_hospitals', 'floor_raise_removed',
               'raise_vs_cut_pct_no_floor', 'cap_hospitals', 'cap_on_history', 'low_drug_share', 'implied_zero', 'candidates', 'forprofit_cms_coded', 'forprofit_table112', 'forprofit_exempt', 'forprofit_hrsa',
               'forprofit_with_cut')


def write_site(res, scal, checks):
    res = sorted(res, key=lambda r: r['ccn'])
    rows = [[get(r) for _, _, get in COLUMNS] for r in res]
    meta = dict(
        constants=dict(oldRate=model.OLD_RATE, discount=round(1 - model.NEW_RATE, 4), cut=model.CUT, gain=model.GAIN, targetCut=model.TARGET_CUT,
                       cf2027=model.CF_2027, cf2027Offset=model.CF_2027_OFFSET, cap=model.CAP,
                       lowDrugPay=LOW_DRUG_PAY, lowDrugShare=LOW_DRUG_SHARE),
        fit={k: round(v, 4) for k, v in scal.items()},
        checks={k: checks[k] for k in PAGE_CHECKS},
        table112={g: list(v) for g, v in TABLE.items()},
    )
    data = dict(meta=meta, cols=[c for c, _, _ in COLUMNS], rows=rows)
    out = ROOT / 'web' / 'src' / 'data' / 'swap.json'
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, separators=(',', ':')) + '\n', encoding='utf-8')
    print('wrote %s (%.0f KB)' % (out.relative_to(ROOT), out.stat().st_size / 1024))
    dl = ROOT / 'docs' / 'data' / '340b-swap-cy2027-hospitals.csv'
    dl.parent.mkdir(parents=True, exist_ok=True)
    csv_cols = [(head, get) for _, head, get in COLUMNS if head]
    with open(dl, 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f, lineterminator='\n')
        w.writerow([h for h, _ in csv_cols] + ['cms_net_change'])
        for r in res:
            w.writerow([get(r) for _, get in csv_cols] + [cents(cents(r['n']) - cents(r['m']))])

if __name__ == '__main__':
    main()
