import { boardAddress, JOB_BOARDS } from '@/lib/job-boards';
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
  /** The day its board was read, when not CHECKED_ON. */
  checkedOn?: string;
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
        text: `The company's public ${JOB_BOARDS[provider].name} job board`,
        url: boardAddress(provider, token),
        checkedOn: entry.checkedOn ?? CHECKED_ON,
      },
      has_india_presence: {
        text: 'Its public job board listed open roles located in India',
        url: boardAddress(provider, token),
        checkedOn: entry.checkedOn ?? CHECKED_ON,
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
const CONSUMER: Industry = 'Consumer apps';
const GAMING: Industry = 'Media and gaming';
const HARDWARE: Industry = 'Manufacturing and hardware';
const SERVICES: Industry = 'Consulting and services';

/** Added after a count of open jobs in India, board by board. Each had five or more. */
const COUNTED_ON = '2026-12-30';
const COUNTED: [string, string, BoardProvider, string, Industry?][] = [
  ['Brillio', 'brillio.com', 'lever', 'brillio-2', SERVICES],
  ['Point72', 'point72.com', 'greenhouse', 'point72'],
  ['PubMatic', 'pubmatic.com', 'greenhouse', 'pubmatic', SAAS],
  ['Sigmoid', 'sigmoid.com', 'greenhouse', 'sigmoid', DATA],
  ['Anaplan', 'anaplan.com', 'greenhouse', 'anaplan', SAAS],
  ['WPP', 'wpp.com', 'greenhouse', 'wpp', SERVICES],
  ['Tekion', 'tekion.com', 'ashby', 'tekion', SAAS],
  ['Payoneer', 'payoneer.com', 'greenhouse', 'payoneer', FINTECH],
  ['Addepar', 'addepar.com', 'greenhouse', 'addepar1', FINTECH],
  ['Zenoti', 'zenoti.com', 'greenhouse', 'zenoti', SAAS],
  ['Entrata', 'entrata.com', 'lever', 'entrata', SAAS],
  ['Arcesium', 'arcesium.com', 'greenhouse', 'arcesiumllc', FINTECH],
  ['HackerRank', 'hackerrank.com', 'greenhouse', 'hackerrank', SAAS],
  ['Onit', 'onit.com', 'lever', 'onit', SAAS],
  ['IMC Trading', 'imc.com', 'greenhouse', 'imc'],
  ['Astera Labs', 'asteralabs.com', 'greenhouse', 'asteralabs', HARDWARE],
  ['AlphaSense', 'alpha-sense.com', 'greenhouse', 'alphasense', DATA],
  ['Dun & Bradstreet', 'dnb.com', 'lever', 'dnb', DATA],
  ['Ema', 'ema.ai', 'ashby', 'ema', DATA],
  ['Tower Research Capital', 'tower-research.com', 'greenhouse', 'towerresearchcapital'],
  ['Veeva', 'veeva.com', 'lever', 'veeva', SAAS],
  ['Truecaller', 'truecaller.com', 'greenhouse', 'truecaller', CONSUMER],
  ['Bolna', 'bolna.ai', 'ashby', 'bolna', DATA],
  ['Couchbase', 'couchbase.com', 'greenhouse', 'couchbaseinc', DATA],
  ['Glance', 'glance.com', 'greenhouse', 'glance', CONSUMER],
  ['JumpCloud', 'jumpcloud.com', 'lever', 'jumpcloud', SAAS],
  ['Sumo Logic', 'sumologic.com', 'greenhouse', 'sumologic', SAAS],
  ['SentinelOne', 'sentinelone.com', 'greenhouse', 'sentinellabs', SAAS],
  ['Graviton Research Capital', 'gravitontrading.com', 'greenhouse', 'gravitonresearchcapital'],
  ['Atlys', 'atlys.com', 'ashby', 'atlys', CONSUMER],
  ['Lyzr', 'lyzr.ai', 'ashby', 'lyzr', DATA],
  ['JFrog', 'jfrog.com', 'greenhouse', 'jfrog', SAAS],
  ['Glean', 'glean.com', 'greenhouse', 'gleanwork', DATA],
  ['CommerceIQ', 'commerceiq.ai', 'greenhouse', 'commerceiq', SAAS],
  ['Harness', 'harness.io', 'greenhouse', 'harnessinc', SAAS],
  ['Coupa', 'coupa.com', 'lever', 'coupa', SAAS],
  ['FloQast', 'floqast.com', 'lever', 'floqast', SAAS],
  ['Bureau', 'bureau.id', 'ashby', 'bureau', SAAS],
  ['Toast', 'toasttab.com', 'greenhouse', 'toast', SAAS],
  ['AQR', 'aqr.com', 'greenhouse', 'aqr'],
  ['Anthropic', 'anthropic.com', 'greenhouse', 'anthropic', DATA],
  ['Yext', 'yext.com', 'greenhouse', 'yext', SAAS],
  ['6sense', '6sense.com', 'greenhouse', '6sense', SAAS],
  ['WorldQuant', 'worldquant.com', 'greenhouse', 'worldquant'],
  ['Coinbase', 'coinbase.com', 'greenhouse', 'coinbase', FINTECH],
  ['Scopely', 'scopely.com', 'greenhouse', 'scopely', GAMING],
  ['FamApp', 'famapp.in', 'lever', 'fampay', FINTECH],
  ['Zuora', 'zuora.com', 'greenhouse', 'zuora', SAAS],
  ['Commvault', 'commvault.com', 'greenhouse', 'commvault', SAAS],
  ['Cerebras', 'cerebras.ai', 'ashby', 'cerebras', HARDWARE],
  ['SingleStore', 'singlestore.com', 'greenhouse', 'singlestore', DATA],
  ['Sophos', 'sophos.com', 'ashby', 'sophos', SAAS],
  ['Guidepoint', 'guidepoint.com', 'greenhouse', 'guidepoint', SERVICES],
  ['SigNoz', 'signoz.io', 'ashby', 'signoz', SAAS],
  ['ZoomInfo', 'zoominfo.com', 'greenhouse', 'zoominfo', DATA],
  ['SpotDraft', 'spotdraft.com', 'ashby', 'spotdraft', SAAS],
  ['Samsara', 'samsara.com', 'greenhouse', 'samsara', SAAS],
  ['Headout', 'headout.com', 'ashby', 'headout', CONSUMER],
];

const FIRST: Entry[] = [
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
];

/** Read only when JOB_SOURCES names their kind of careers site. */
const LARGE: [
  name: string,
  domain: string,
  provider: BoardProvider,
  token: string,
  industry?: Industry,
][] = [
  ['Amazon', 'amazon.com', 'amazon', 'www.amazon.jobs'],
  ['Asian Paints', 'asianpaints.com', 'successfactors', 'careers.asianpaints.com'],
  ['Cipla', 'cipla.com', 'successfactors', 'careers.cipla.com'],
  ['Cognizant', 'cognizant.com', 'cognizant', 'careers.cognizant.com', SERVICES],
  ['HCLTech', 'hcltech.com', 'successfactors', 'careers.hcltech.com', SERVICES],
  ['Wipro', 'wipro.com', 'successfactors', 'careers.wipro.com', SERVICES],
  [
    'Hexaware',
    'hexaware.com',
    'oracle',
    'fa-etqo-saasfaprod1.fa.ocs.oraclecloud.com_CX_1',
    SERVICES,
  ],
  ['Kotak Mahindra Bank', 'kotak.com', 'oracle', 'hcbt.fa.em2.oraclecloud.com_CX_1', FINTECH],
  ['Oracle', 'oracle.com', 'oracle', 'eeho.fa.us2.oraclecloud.com_CX_45001', SAAS],
  // Small and middle Indian employers. Each one's own postings name it, and its website was looked up.
  // Left out: an employer whose own website forbids robots in its terms, or refused ours.
  ['Adda247', 'adda247.com', 'keka', 'adda247_a2c6bcbf-4b57-4b9b-a671-eff8d95be323', 'Education'],
  [
    'CleanMax',
    'cleanmax.com',
    'keka',
    'cleanmax_765fde05-dee9-4a8f-8e87-b2a85d73919b',
    'Climate and energy',
  ],
  ['Eka Care', 'eka.care', 'keka', 'ekacare_114ba46e-561d-4002-9403-a55b0bba5f1a', 'Health'],
  ['Eloelo Group', 'eloelo.in', 'keka', 'eloelo_2529a96e-6553-4589-8ddc-3352d52978cf', GAMING],
  ['Finnable', 'finnable.com', 'keka', 'finnable_67f82490-f56d-4c62-8a59-777b96156a0d', FINTECH],
  ['GoKwik', 'gokwik.co', 'keka', 'gokwik_19d678f6-8b79-4532-a5f0-d57b593a822e', SAAS],
  ['Olyv', 'olyv.co.in', 'keka', 'smartcoin_a6d6f744-09bc-4a25-8a31-edb4868b09bc', FINTECH],
  [
    'Scimplify',
    'scimplify.com',
    'keka',
    'scimplify_6e7d7968-e438-49d0-ac71-9f0487fd4395',
    HARDWARE,
  ],
  ['Smytten', 'smytten.com', 'keka', 'smytten_ad7d3661-b164-4cae-954e-ab77a7760a05', CONSUMER],
  ['Zomint', 'zomint.com', 'keka', 'zomint_6baa5735-0e9a-4985-b522-05518196119d', FINTECH],
  [
    'Academian',
    'academian.com',
    'keka',
    'academian_5cd4f602-d7ab-4fc1-95d2-fc8571d1566f',
    'Education',
  ],
  [
    'Advantum Health',
    'advantumhealth.com',
    'keka',
    'advantum_12ca16f5-4999-4d22-b136-df9b5b91a0b1',
    'Health',
  ],
  [
    'Amber',
    'amberstudent.com',
    'keka',
    'amberstudent_228f83f5-48b3-474a-b753-4fce2be7524f',
    'Education',
  ],
  [
    'GoComet',
    'gocomet.com',
    'keka',
    'gocomet_f83ffa9c-65f8-451a-b4ad-ead39efd7867',
    'Logistics and mobility',
  ],
  ['GreyB', 'greyb.com', 'keka', 'greyb_27d4f193-9b69-4e7d-9bfe-1a732ca3b0aa', SERVICES],
  ['Loop Health', 'loophealth.com', 'keka', 'loop_3c648902-7075-4758-8ad3-c077e36641f4', 'Health'],
  [
    'Pennant Technologies',
    'pennanttech.com',
    'keka',
    'pennanttech_376d9c3f-945f-45f3-8812-abfd9bad9c03',
    FINTECH,
  ],
  [
    'QueueBuster',
    'queuebuster.co',
    'keka',
    'queuebuster_29f9408b-2915-4561-ae6c-5fdcb150e2d0',
    SAAS,
  ],
  ['Remidio', 'remidio.com', 'keka', 'remidio_960a41d6-5947-4648-888a-d99c9e9412b5', 'Health'],
  ["Sid's Farm", 'sidsfarm.com', 'keka', 'sidsfarm_10d8ab51-72ce-44b2-bff3-1c6dffc25115', CONSUMER],
  [
    'Smile Foundation',
    'smilefoundationindia.org',
    'keka',
    'smilefoundation_63182f3f-0116-42e9-b901-612d96e5c005',
  ],
  [
    'SurveySparrow',
    'surveysparrow.com',
    'keka',
    'surveysparrow_ffab7c1d-4cc3-4518-b0a7-7e0b9ebb461e',
    SAAS,
  ],
  [
    'Team Pumpkin',
    'teampumpkin.com',
    'keka',
    'teampumpkin_ddb22df8-3354-463d-9422-186d3f7dfb6e',
    SERVICES,
  ],
  ['The/Nudge Institute', 'thenudge.org', 'keka', 'thenudge_fa843d2b-e9a3-4f1f-8077-a60938ccaa86'],
  [
    'UniAthena',
    'uniathena.com',
    'keka',
    'uniathena_ad5dc41e-6086-4ba7-8ccb-c7558e8fd1b0',
    'Education',
  ],
];

export const LARGE_EMPLOYERS: BoardCompanyInput[] = LARGE.map(
  ([name, domain, provider, token, industry]) =>
    company({
      name,
      domain,
      board: [provider, token],
      ...(industry ? { industry } : {}),
      checkedOn: '2026-12-31',
    }),
);

export const COMPANY_SEED_LIST: BoardCompanyInput[] = [
  ...FIRST,
  ...COUNTED.map(([name, domain, provider, token, industry]): Entry => ({
    name,
    domain,
    board: [provider, token],
    ...(industry ? { industry } : {}),
    checkedOn: COUNTED_ON,
  })),
].map(company);
