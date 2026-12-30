import { companyKey } from '@/lib/company-name';
import { getConfig } from '@/lib/config';
import { closeDb } from '@/lib/db';
import { sqlPool } from '@/lib/db/tx';
import { getLogger } from '@/lib/logger';
import { upsertSampleCompany } from '@/modules/companies';
import { followCompany, listSearches, readNewPostings, saveSearch } from '@/modules/job-search';
import { recomputeMatchesForUser } from '@/modules/matching';
import { importManualRoles } from '@/modules/roles';
import type { FeedRole } from '@/ports/job-feed';

/**
 * More made-up companies and jobs, only for looking at All jobs, Companies and Your market in a
 * development copy: `npx tsx scripts/look-jobs.ts`, after `scripts/seed.ts`. The seed itself
 * stays small, because tests count what is in it. `--many 10000` adds that many plain jobs, to
 * see how fast the pages are. Every company says "(fictional)". Running it again adds nothing.
 */

const SOURCE = { text: 'An example company, for trying Rolish out.' };
const DAY = 86_400_000;

interface LookCompany {
  name: string;
  slug: string;
  about: string | null;
  industry: string;
  stage: string | null;
  size: string | null;
  hq: string;
  cities: string[];
  /** How many jobs of each kind. */
  jobs: Partial<Record<Family, number>>;
  /** Whether its postings state pay: often, now and then, or never. */
  pay: number;
}

type Family =
  'product' | 'engineering' | 'data' | 'design' | 'sales' | 'customer' | 'marketing' | 'people';

const COMPANIES: LookCompany[] = [
  {
    name: 'Lanternfish (fictional)',
    slug: 'lanternfish',
    about: 'Bookkeeping software for shops with one till and no accountant.',
    industry: 'Software and SaaS',
    stage: 'Series B',
    size: '201-1,000',
    hq: 'Bengaluru, India',
    cities: ['Bengaluru', 'Pune'],
    jobs: { product: 5, engineering: 8, data: 3, design: 2, sales: 3 },
    pay: 0.8,
  },
  {
    name: 'Monsoon Mobility (fictional)',
    slug: 'monsoon',
    about: 'Shared electric vans that take the same people to work every day.',
    industry: 'Logistics and mobility',
    stage: 'Series C or later',
    size: '1,001-5,000',
    hq: 'Gurugram, India',
    cities: ['Delhi', 'Bengaluru', 'Hyderabad'],
    jobs: { product: 4, engineering: 7, data: 3, customer: 4, people: 1 },
    pay: 0.5,
  },
  {
    name: 'Paperboat Bank (fictional)',
    slug: 'paperboat',
    about: null,
    industry: 'Fintech',
    stage: 'Public',
    size: '5,000+',
    hq: 'Mumbai, India',
    cities: ['Mumbai', 'Bengaluru'],
    jobs: { product: 5, engineering: 6, data: 4, sales: 3, people: 2 },
    pay: 0.35,
  },
  {
    name: 'Clinic Next Door (fictional)',
    slug: 'clinicnext',
    about: 'Video visits with a doctor who has read your file before the call.',
    industry: 'Health',
    stage: 'Series A',
    size: '51-200',
    hq: 'Pune, India',
    cities: ['Pune'],
    jobs: { product: 2, engineering: 4, design: 2, customer: 2 },
    pay: 0.6,
  },
  {
    name: 'Slate and Chalk (fictional)',
    slug: 'slatechalk',
    about: null,
    industry: 'Education',
    stage: 'Series B',
    size: '201-1,000',
    hq: 'Bengaluru, India',
    cities: ['Bengaluru', 'Chennai'],
    jobs: { product: 3, engineering: 4, marketing: 3, design: 1 },
    pay: 0.4,
  },
  {
    name: 'Basil Grocer (fictional)',
    slug: 'basil',
    about: null,
    industry: 'E-commerce and retail',
    stage: 'Series C or later',
    size: '1,001-5,000',
    hq: 'Bengaluru, India',
    cities: ['Bengaluru', 'Hyderabad', 'Mumbai'],
    jobs: { product: 4, engineering: 6, data: 4, marketing: 2, sales: 1 },
    pay: 0.45,
  },
  {
    name: 'Northstar Models (fictional)',
    slug: 'northstar',
    about: 'Small language models that run on a phone without a signal.',
    industry: 'AI and data',
    stage: 'Seed',
    size: '11-50',
    hq: 'Bengaluru, India',
    cities: ['Bengaluru'],
    jobs: { product: 2, engineering: 4, data: 5 },
    pay: 0.9,
  },
  {
    name: 'Riverbend Energy (fictional)',
    slug: 'riverbend',
    about: null,
    industry: 'Climate and energy',
    stage: 'Series A',
    size: '51-200',
    hq: 'Chennai, India',
    cities: ['Chennai', 'Pune'],
    jobs: { product: 1, engineering: 4, data: 1, sales: 2 },
    pay: 0.2,
  },
  {
    name: 'Firefly Games (fictional)',
    slug: 'firefly',
    about: null,
    industry: 'Media and gaming',
    stage: 'Bootstrapped',
    size: '51-200',
    hq: 'Hyderabad, India',
    cities: ['Hyderabad'],
    jobs: { product: 2, engineering: 3, design: 3, marketing: 1 },
    pay: 0,
  },
  {
    name: 'Marigold Threads (fictional)',
    slug: 'marigoldthreads',
    about: null,
    industry: 'Consumer apps',
    stage: 'Pre-seed',
    size: '1-10',
    hq: 'Jaipur, India',
    cities: ['Jaipur'],
    jobs: { product: 1, design: 1, marketing: 1 },
    pay: 0,
  },
  {
    name: 'Anvil Robotics (fictional)',
    slug: 'anvil',
    about: null,
    industry: 'Manufacturing and hardware',
    stage: null,
    size: null,
    hq: 'Pune, India',
    cities: ['Pune'],
    jobs: { engineering: 5, product: 1 },
    pay: 0.3,
  },
  {
    name: 'Halfway House Software (fictional)',
    slug: 'halfway',
    about: 'One calendar for teams that never share an office.',
    industry: 'Software and SaaS',
    stage: 'Series B',
    size: '201-1,000',
    hq: 'Remote',
    cities: [],
    jobs: { product: 4, engineering: 5, customer: 3, design: 2 },
    pay: 0.7,
  },
];

interface Kind {
  titles: [string, number][];
  teams: string[];
  skills: string[];
  /** Middle of the pay for a senior, in lakh a year. */
  lakh: number;
  does: string[];
}
const KINDS: Record<Family, Kind> = {
  product: {
    titles: [
      ['Senior Product Manager', 5],
      ['Product Manager', 3],
      ['Group Product Manager', 9],
      ['Senior Product Manager', 6],
      ['Associate Product Manager', 1],
      ['Principal Product Manager', 10],
    ],
    teams: [
      'Payments',
      'Growth',
      'Search',
      'Onboarding',
      'Pricing',
      'Partner tools',
      'Mobile',
      'Trust',
    ],
    skills: [
      'SQL',
      'A/B testing',
      'User research',
      'Roadmapping',
      'Figma',
      'Stakeholder management',
      'Jira',
      'Python',
      'Google Analytics',
      'Machine learning',
      'Payments',
      'Pricing',
      'Tableau',
    ],
    lakh: 46,
    does: [
      'Decide what the team builds next, and say why in writing',
      'Sit with customers every week and bring back what they do, not what they say',
      'Own one number and report on it each month',
      'Work with design and engineering from the first sketch to the week after launch',
    ],
  },
  engineering: {
    titles: [
      ['Senior Backend Engineer', 5],
      ['Software Engineer', 2],
      ['Staff Engineer', 9],
      ['Frontend Engineer', 3],
      ['Senior Android Developer', 5],
      ['DevOps Engineer', 4],
    ],
    teams: ['Platform', 'Checkout', 'Mobile', 'Infrastructure', 'Search'],
    skills: [
      'Golang',
      'Java',
      'Kubernetes',
      'PostgreSQL',
      'React',
      'TypeScript',
      'AWS',
      'Kafka',
      'Docker',
      'Python',
      'Kotlin',
      'Redis',
      'Terraform',
    ],
    lakh: 42,
    does: [
      'Design and run services that a million people lean on each day',
      'Review code with care and write down what was decided',
      'Be on call one week in six, and fix the cause',
    ],
  },
  data: {
    titles: [
      ['Data Analyst', 2],
      ['Senior Data Scientist', 5],
      ['Analytics Engineer', 3],
      ['Machine Learning Engineer', 4],
    ],
    teams: ['Growth', 'Risk', 'Supply', 'Forecasting'],
    skills: [
      'SQL',
      'Python',
      'dbt',
      'Airflow',
      'Tableau',
      'Machine learning',
      'PyTorch',
      'Snowflake',
      'Spark',
      'Power BI',
      'A/B testing',
    ],
    lakh: 34,
    does: [
      'Answer the question behind the question',
      'Keep the numbers that the company is run by right',
    ],
  },
  design: {
    titles: [
      ['Senior Product Designer', 5],
      ['Product Designer', 3],
      ['UX Researcher', 3],
    ],
    teams: ['Core app', 'Design system', 'Onboarding'],
    skills: ['Figma', 'Prototyping', 'User research', 'Wireframing', 'Sketch'],
    lakh: 32,
    does: [
      'Draw, test, throw away and draw again',
      'Look after the parts that every screen is made of',
    ],
  },
  sales: {
    titles: [
      ['Account Executive', 3],
      ['Senior Account Manager', 5],
      ['Business Development Manager', 4],
    ],
    teams: ['Mid market', 'Enterprise', 'West India'],
    skills: ['Salesforce', 'CRM', 'HubSpot', 'Forecasting', 'Excel'],
    lakh: 22,
    does: [
      'Find, meet and win customers in your region',
      'Tell the product team what lost the deals that were lost',
    ],
  },
  customer: {
    titles: [
      ['Customer Success Manager', 3],
      ['Support Specialist', 1],
      ['Implementation Lead', 6],
    ],
    teams: ['Mid market', 'Operations'],
    skills: ['CRM', 'Jira', 'Excel', 'SQL'],
    lakh: 16,
    does: ['Get new customers to their first good week', 'Answer in plain words, the same day'],
  },
  marketing: {
    titles: [
      ['Growth Marketing Manager', 4],
      ['Content Lead', 5],
      ['Brand Manager', 4],
    ],
    teams: ['Growth', 'Brand'],
    skills: ['SEO', 'Google Analytics', 'Content marketing', 'SEM', 'HubSpot', 'A/B testing'],
    lakh: 24,
    does: ['Find the people who need this, and say it so that they see it'],
  },
  people: {
    titles: [
      ['Talent Partner', 3],
      ['HR Business Partner', 6],
    ],
    teams: ['Hiring', 'People'],
    skills: ['Excel', 'Stakeholder management'],
    lakh: 20,
    does: ['Hire well, and look after people once they are here'],
  },
};

/** The same "random" numbers on every run. */
function dice(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

function postingsOf(company: LookCompany, index: number, today: Date): FeedRole[] {
  const roll = dice(4_001 + index * 97);
  const pick = <T>(list: T[]): T => list[Math.floor(roll() * list.length)] as T;
  const seen = new Set<string>();
  return (Object.entries(company.jobs) as [Family, number][]).flatMap(([family, count]) => {
    const kind = KINDS[family];
    return Array.from({ length: count }, (_, at): FeedRole => {
      const [name, years] = kind.titles[(at + index) % kind.titles.length] as [string, number];
      let title = `${name}, ${pick(kind.teams)}`;
      for (let next = 0; seen.has(title) && next < kind.teams.length; next += 1) {
        title = `${name}, ${kind.teams[next]}`;
      }
      seen.add(title);
      const isRemote = company.cities.length === 0 || roll() < 0.18;
      const places = isRemote ? ['Remote, India'] : [`${pick(company.cities)}, India`];
      if (!isRemote && roll() < 0.2) places.push(`${pick(company.cities)}, India`);
      const skills = [...kind.skills].sort(() => roll() - 0.5).slice(0, 3 + Math.floor(roll() * 3));
      const middle = kind.lakh * (0.42 + years * 0.115) * (0.82 + roll() * 0.4);
      const low = Math.max(4, Math.round(middle * 0.84));
      const high = Math.round(middle * 1.18) + 1;
      // More were posted lately than long ago, as on a real board.
      const daysAgo = Math.floor(78 * roll() ** 1.7);
      const isContract = roll() < 0.05;
      return {
        externalId: `look-${company.slug}-${family}-${at}`,
        title,
        locations: [...new Set(places)],
        countryCode: null,
        isRemote,
        department: family.charAt(0).toUpperCase() + family.slice(1),
        employmentType: isContract ? 'Contract' : 'Full-time',
        descriptionText: [
          `${company.name.replace(' (fictional)', '')} is looking for a ${name.toLowerCase()}.`,
          'What you will do:',
          ...kind.does.map((line) => `• ${line}`),
          'What we look for:',
          `• ${years}+ years of experience in ${family}`,
          `• Working knowledge of ${skills.slice(0, 2).join(' and ')}`,
          ...(skills.length > 2 ? [`• Good to have: ${skills.slice(2).join(', ')}`] : []),
        ].join('\n'),
        applyUrl: `https://jobs.example.com/${company.slug}/${family}-${at}`,
        postedAt: new Date(today.getTime() - daysAgo * DAY),
        updatedAt: null,
        pay:
          !isContract && roll() < company.pay
            ? { min: low * 100_000, max: high * 100_000, currency: 'INR', interval: 'year' }
            : null,
      };
    });
  });
}

async function many(count: number): Promise<void> {
  const { id } = await upsertSampleCompany({
    name: 'Ten Thousand Doors (fictional)',
    websiteDomain: 'doors.example',
    industry: null,
    fundingStage: null,
    sizeBand: null,
    hqLocation: null,
    hasIndiaPresence: null,
    sources: {},
  });
  // Straight into the table: the list is what is timed, not the import.
  await sqlPool().query(
    `INSERT INTO roles (company_id, provider, external_id, title, department, employment_type, is_remote,
       india_fit, description_text, apply_url, posted_at, content_hash, first_seen_at, last_seen_at, engagement)
     SELECT $1, 'manual', 'many-' || n,
       (ARRAY['Senior','Staff','Lead','Junior','Principal'])[1 + n % 5] || ' ' ||
       (ARRAY['Product Manager','Backend Engineer','Data Analyst','Product Designer','Account Executive'])[1 + n % 5]
         || ' ' || n, 'Team ' || n % 40, 'Full-time', false,
       CASE WHEN n % 6 = 0 THEN 'india' ELSE 'elsewhere' END,
       repeat('We build things that people use every day and look after them well. ', 60)
         || (ARRAY['Python','SQL and Figma','Kubernetes on AWS','Java','Excel'])[1 + n % 5]
         || E'\\n' || n % 12 || '+ years of experience',
       'https://jobs.example.com/many/' || n, now() - make_interval(hours => n % 2000),
       md5(n::text) || md5(n::text), now() - interval '3 days', now(), 'full_time'
     FROM generate_series(1, $2::int) n
     ON CONFLICT DO NOTHING`,
    [id, count],
  );
  await sqlPool().query(
    `INSERT INTO role_locations (role_id, name, india_city, is_india, position)
     SELECT id, CASE WHEN india_fit = 'india' THEN 'Bengaluru, India' ELSE 'Lisbon, Portugal' END,
            CASE WHEN india_fit = 'india' THEN 'Bengaluru' END, india_fit = 'india', 0
     FROM roles WHERE company_id = $1 ON CONFLICT DO NOTHING`,
    [id],
  );
}

/** What a candidate has here after some days: companies they follow, a search, people they know. */
async function ownThings(userId: number): Promise<void> {
  const before = new Date(Date.now() - 3 * 86_400_000);
  const ids = async (names: string[]) =>
    (
      await sqlPool().query<{ id: number; name: string }>(
        'SELECT id, name FROM companies WHERE name = ANY($1)',
        [names],
      )
    ).rows;
  for (const { id } of await ids(['Lanternfish (fictional)', 'Halfway House Software (fictional)']))
    await followCompany(userId, id, true, { now: before });
  const kept = await listSearches(userId);
  if (kept.length === 0) {
    await saveSearch(
      userId,
      { name: 'Remote product jobs', query: '?remote=1&kind=product', email: 'off' },
      { now: before },
    );
    await saveSearch(
      userId,
      { name: 'Pune, pay stated', query: '?pay=stated&city=Pune', email: 'off' },
      { now: before },
    );
  }
  const people = [
    ['Meher', 'Sample', 'Lanternfish (fictional)', 'Engineering Manager'],
    ['Tara', 'Sample', 'Lanternfish (fictional)', 'Recruiter'],
    ['Joel', 'Sample', 'Basil Grocer (fictional)', 'Product Manager'],
  ];
  for (const [first, last, company, position] of people)
    await sqlPool().query(
      `INSERT INTO connections (user_id, match_key, first_name, last_name, connected_on, company_name,
         company_key, company_source, position, role_group)
       VALUES ($1, $2, $3, $4, '2024-03-04', $5, $6, 'file', $7, $8) ON CONFLICT DO NOTHING`,
      [
        userId,
        `look-${first}`,
        first,
        last,
        company,
        companyKey(company!),
        position,
        position === 'Recruiter' ? 'recruiting' : 'other',
      ],
    );
}

async function main(): Promise<void> {
  if (getConfig().isProduction) throw new Error('Refusing to add sample data in production.');
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  let jobs = 0;
  try {
    for (const [index, company] of COMPANIES.entries()) {
      const { id } = await upsertSampleCompany({
        name: company.name,
        websiteDomain: `${company.slug}.example`,
        industry: company.industry,
        fundingStage: company.stage,
        sizeBand: company.size,
        hqLocation: company.hq,
        hasIndiaPresence: true,
        sources: {
          industry: SOURCE,
          hq_location: SOURCE,
          has_india_presence: SOURCE,
          ...(company.stage ? { funding_stage: SOURCE } : {}),
          ...(company.size ? { size_band: SOURCE } : {}),
        },
      });
      const postings = postingsOf(company, index, today);
      await importManualRoles(id, postings);
      jobs += postings.length;
      await sqlPool().query('UPDATE companies SET about = $2 WHERE id = $1', [id, company.about]);
    }
    // As if the boards had been read all along, and some jobs had been filled since.
    await sqlPool().query(
      `UPDATE roles SET first_seen_at = posted_at, updated_at = now(),
         closed_at = CASE WHEN id % 9 = 0 AND posted_at < now() - interval '14 days'
                          THEN posted_at + interval '12 days' END
       WHERE external_id LIKE 'look-%'`,
    );
    const at = process.argv.indexOf('--many');
    if (at > 0) await many(Number(process.argv[at + 1]));
    await readNewPostings();
    const { rows } = await sqlPool().query<{ user_id: number }>(
      'SELECT user_id FROM candidate_profiles',
    );
    for (const { user_id } of rows) {
      await recomputeMatchesForUser(user_id, { explain: false });
      await ownThings(user_id);
    }
    getLogger().info('look_jobs.done', { companies: COMPANIES.length, jobs });
  } finally {
    await closeDb();
  }
}

main().catch((error: unknown) => {
  getLogger().error('look_jobs.failed', { err: error });
  process.exitCode = 1;
});
