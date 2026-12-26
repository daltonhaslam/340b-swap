export const SITE = {
  name: 'The 340B Swap',
  url: 'https://340b-swap.vercel.app',
  byline: 'Dalton Haslam, MD, MBA',
  linkedin: 'https://www.linkedin.com/in/dalton-haslam',
  repo: 'https://github.com/daltonhaslam/340b-swap',
  sister: { name: 'Paid & Penalized', url: 'https://paidandpenalized.org' },
};

// Reader feedback: a shared Google Form, with this site and page prefilled (both visible and editable by the reader).
const FORM = 'https://docs.google.com/forms/d/e/1FAIpQLSekdB41siZs44_4gLNBGD2OqalK2TGNk7o8Q0bHl20ggYBy_Q/viewform';
export const FEEDBACK = `${FORM}?entry.2047320042=${encodeURIComponent(SITE.name)}&entry.1326474028=${encodeURIComponent(SITE.url)}`;

// Everything on the page is as of this date: the final rule went on public inspection Nov. 4, 2026.
export const AS_OF = 'Nov. 5, 2026';

export const DISCLAIMER = 'An independent, personal project. It does not represent the work or the view of the author’s employer, CMS, '
  + 'HRSA, or any hospital, drug maker or industry group. Not affiliated with or endorsed by CMS, HRSA or any hospital. '
  + 'Estimates, not a forecast of actual payments; not legal, financial or investment advice.';

export const RULE = {
  title: 'CY 2027 OPPS/ASC final rule with comment period (CMS-1850-FC)',
  pi: 'https://public-inspection.federalregister.gov/2026-22739.pdf',
  page: 'https://www.cms.gov/medicare/payment/prospective-payment-systems/hospital-outpatient/regulations-notices/cms-1850-fc',
};

export const CSV_PATH = '/data/340b-swap-cy2027-hospitals.csv';
export const HRSA = 'https://340bopais.hrsa.gov/Reports';
export const HCRIS = 'https://www.cms.gov/data-research/statistics-trends-and-reports/cost-reports';
export const AS_OF_ISO = '2026-11-05';
export const LICENSE = 'https://github.com/daltonhaslam/340b-swap/blob/main/LICENSE';
export const DATA_YEAR = 'CY 2027';

// Hospitals CMS leaves out of its impact file (final rule, pp. 1216–1217). Used on the story, the state pages and the search.
// "Medicare-designated": hospitals such as Karmanos Cancer Center are paid under the usual rules and are in the file.
export const NOT_IN_ESTIMATE = 'Medicare-designated children’s and cancer hospitals aren’t in CMS’s estimate, nor are critical access, '
  + 'Indian Health Service, tribal and Maryland hospitals or those in Guam, the U.S. Virgin Islands, American Samoa and the Northern Mariana Islands.';
