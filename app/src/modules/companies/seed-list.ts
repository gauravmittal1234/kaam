import type { BoardCompanyInput, BoardProvider } from './types';

/**
 * The first companies whose public job boards Rolish reads. These are real companies.
 *
 * Every board name below returned open roles in India when read on CHECKED_ON, which is
 * what "India presence" means here. Only company-level public facts are kept. Industry,
 * headquarters and stage were written from public knowledge and were not re-checked on
 * that day; where a fact was not certain it is left out (null) rather than guessed. Size
 * is left out for every company: headcount changes too often to state without a dated source.
 */

const CHECKED_ON = '2026-12-26';
const CURATED = 'Public knowledge, added when the list was curated; not re-checked.';

const BOARD_URL: Record<BoardProvider, (token: string) => string> = {
  greenhouse: (token) => `https://boards.greenhouse.io/${token}`,
  lever: (token) => `https://jobs.lever.co/${token}`,
  ashby: (token) => `https://jobs.ashbyhq.com/${token}`,
};
const BOARD_NAME: Record<BoardProvider, string> = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
};

type Industry = NonNullable<BoardCompanyInput['industry']>;

interface Entry {
  name: string;
  domain: string;
  board: [BoardProvider, string];
  industry?: Industry;
  hq?: string;
  /** Stock exchange and ticker, for a listed company. */
  listed?: string;
  /** Private, and has publicly announced a Series C or a later round. */
  lateStage?: boolean;
}

function company(entry: Entry): BoardCompanyInput {
  const [provider, token] = entry.board;
  const fundingStage = entry.listed ? 'Public' : entry.lateStage ? 'Series C or later' : null;
  return {
    name: entry.name,
    websiteDomain: entry.domain,
    industry: entry.industry ?? null,
    fundingStage,
    sizeBand: null,
    hqLocation: entry.hq ?? null,
    hasIndiaPresence: true,
    board: { provider, token },
    sources: {
      board: {
        text: `The company's public ${BOARD_NAME[provider]} job board`,
        url: BOARD_URL[provider](token),
        checkedOn: CHECKED_ON,
      },
      has_india_presence: {
        text: 'Its public job board listed open roles located in India',
        url: BOARD_URL[provider](token),
        checkedOn: CHECKED_ON,
      },
      ...(entry.industry ? { industry: { text: CURATED } } : {}),
      ...(entry.hq ? { hq_location: { text: CURATED } } : {}),
      ...(fundingStage
        ? {
            funding_stage: {
              text: entry.listed
                ? `Publicly listed (${entry.listed}). ${CURATED}`
                : `Has announced a Series C or later funding round. ${CURATED}`,
            },
          }
        : {}),
    },
  };
}

const SAAS: Industry = 'Software and SaaS';
const DATA: Industry = 'AI and data';
const FINTECH: Industry = 'Fintech';

export const COMPANY_SEED_LIST: BoardCompanyInput[] = [
  // Greenhouse
  {
    name: 'Okta',
    domain: 'okta.com',
    board: ['greenhouse', 'okta'],
    industry: SAAS,
    hq: 'San Francisco, USA',
    listed: 'NASDAQ: OKTA',
  },
  {
    name: 'MongoDB',
    domain: 'mongodb.com',
    board: ['greenhouse', 'mongodb'],
    industry: SAAS,
    hq: 'New York, USA',
    listed: 'NASDAQ: MDB',
  },
  {
    name: 'Zscaler',
    domain: 'zscaler.com',
    board: ['greenhouse', 'zscaler'],
    industry: SAAS,
    hq: 'San Jose, USA',
    listed: 'NASDAQ: ZS',
  },
  {
    name: 'Pure Storage',
    domain: 'purestorage.com',
    board: ['greenhouse', 'purestorage'],
    listed: 'NYSE: PSTG',
  },
  {
    name: 'Databricks',
    domain: 'databricks.com',
    board: ['greenhouse', 'databricks'],
    industry: DATA,
    hq: 'San Francisco, USA',
    lateStage: true,
  },
  {
    name: 'Stripe',
    domain: 'stripe.com',
    board: ['greenhouse', 'stripe'],
    industry: FINTECH,
    lateStage: true,
  },
  {
    name: 'Rubrik',
    domain: 'rubrik.com',
    board: ['greenhouse', 'rubrik'],
    industry: SAAS,
    hq: 'Palo Alto, USA',
    listed: 'NYSE: RBRK',
  },
  {
    name: 'Zeta Global',
    domain: 'zetaglobal.com',
    board: ['greenhouse', 'zetaglobal'],
    industry: SAAS,
    hq: 'New York, USA',
    listed: 'NYSE: ZETA',
  },
  { name: 'InMobi', domain: 'inmobi.com', board: ['greenhouse', 'inmobi'], hq: 'Bengaluru, India' },
  {
    name: 'HighRadius',
    domain: 'highradius.com',
    board: ['greenhouse', 'highradius'],
    industry: SAAS,
    hq: 'Houston, USA',
    lateStage: true,
  },
  {
    name: 'Smartsheet',
    domain: 'smartsheet.com',
    board: ['greenhouse', 'smartsheet'],
    industry: SAAS,
    hq: 'Bellevue, USA',
  },
  {
    name: 'Tide',
    domain: 'tide.co',
    board: ['greenhouse', 'tide'],
    industry: FINTECH,
    hq: 'London, UK',
  },
  {
    name: 'Celonis',
    domain: 'celonis.com',
    board: ['greenhouse', 'celonis'],
    industry: SAAS,
    lateStage: true,
  },
  {
    name: 'Razorpay',
    domain: 'razorpay.com',
    board: ['greenhouse', 'razorpaysoftwareprivatelimited'],
    industry: FINTECH,
    hq: 'Bengaluru, India',
    lateStage: true,
  },
  {
    name: 'GitLab',
    domain: 'gitlab.com',
    board: ['greenhouse', 'gitlab'],
    industry: SAAS,
    listed: 'NASDAQ: GTLB',
  },
  {
    name: 'Netskope',
    domain: 'netskope.com',
    board: ['greenhouse', 'netskope'],
    industry: SAAS,
    hq: 'Santa Clara, USA',
  },
  {
    name: 'Fivetran',
    domain: 'fivetran.com',
    board: ['greenhouse', 'fivetran'],
    industry: DATA,
    hq: 'Oakland, USA',
    lateStage: true,
  },
  {
    name: 'Twilio',
    domain: 'twilio.com',
    board: ['greenhouse', 'twilio'],
    industry: SAAS,
    hq: 'San Francisco, USA',
    listed: 'NYSE: TWLO',
  },
  {
    name: 'Elastic',
    domain: 'elastic.co',
    board: ['greenhouse', 'elastic'],
    industry: SAAS,
    listed: 'NYSE: ESTC',
  },
  { name: 'Turing', domain: 'turing.com', board: ['greenhouse', 'turing'], hq: 'Palo Alto, USA' },
  {
    name: 'Groww',
    domain: 'groww.in',
    board: ['greenhouse', 'groww'],
    industry: FINTECH,
    hq: 'Bengaluru, India',
  },
  { name: 'Druva', domain: 'druva.com', board: ['greenhouse', 'druva'], industry: SAAS },
  {
    name: 'Yugabyte',
    domain: 'yugabyte.com',
    board: ['greenhouse', 'yugabyte'],
    industry: SAAS,
    hq: 'Sunnyvale, USA',
    lateStage: true,
  },
  { name: 'Observe.AI', domain: 'observe.ai', board: ['greenhouse', 'observeai'], industry: DATA },
  // Lever
  {
    name: 'Paytm',
    domain: 'paytm.com',
    board: ['lever', 'paytm'],
    industry: FINTECH,
    hq: 'Noida, India',
    listed: 'NSE: PAYTM',
  },
  {
    name: 'Meesho',
    domain: 'meesho.com',
    board: ['lever', 'meesho'],
    industry: 'E-commerce and retail',
    hq: 'Bengaluru, India',
  },
  { name: 'Hevo Data', domain: 'hevodata.com', board: ['lever', 'hevodata'], industry: DATA },
  { name: 'Zeta', domain: 'zeta.tech', board: ['lever', 'zeta'], industry: FINTECH },
  {
    name: 'Saviynt',
    domain: 'saviynt.com',
    board: ['lever', 'saviynt'],
    industry: SAAS,
    hq: 'El Segundo, USA',
  },
  {
    name: 'Mindtickle',
    domain: 'mindtickle.com',
    board: ['lever', 'mindtickle'],
    industry: SAAS,
    lateStage: true,
  },
  {
    name: 'Nium',
    domain: 'nium.com',
    board: ['lever', 'nium'],
    industry: FINTECH,
    hq: 'Singapore',
    lateStage: true,
  },
  {
    name: 'CRED',
    domain: 'cred.club',
    board: ['lever', 'cred'],
    industry: FINTECH,
    hq: 'Bengaluru, India',
    lateStage: true,
  },
  { name: 'Netomi', domain: 'netomi.com', board: ['lever', 'netomi'], industry: DATA },
  // Ashby
  {
    name: 'Sarvam AI',
    domain: 'sarvam.ai',
    board: ['ashby', 'sarvam'],
    industry: DATA,
    hq: 'Bengaluru, India',
  },
  {
    name: 'Airwallex',
    domain: 'airwallex.com',
    board: ['ashby', 'airwallex'],
    industry: FINTECH,
    lateStage: true,
  },
  {
    name: 'OpenAI',
    domain: 'openai.com',
    board: ['ashby', 'openai'],
    industry: DATA,
    hq: 'San Francisco, USA',
  },
  {
    name: 'Snowflake',
    domain: 'snowflake.com',
    board: ['ashby', 'snowflake'],
    industry: DATA,
    listed: 'NYSE: SNOW',
  },
  {
    name: 'ClickHouse',
    domain: 'clickhouse.com',
    board: ['ashby', 'clickhouse'],
    industry: DATA,
    lateStage: true,
  },
  {
    name: 'Atlan',
    domain: 'atlan.com',
    board: ['ashby', 'atlan'],
    industry: DATA,
    lateStage: true,
  },
].map((entry) => company(entry as Entry));
