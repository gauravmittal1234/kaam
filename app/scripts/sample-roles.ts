import { upsertSampleCompany } from '@/modules/companies';
import { importManualRoles } from '@/modules/roles';
import type { FeedPay, FeedRole } from '@/ports/job-feed';

/**
 * Made-up companies and roles for local development and browser tests. Nothing here is
 * real: every company name says "(fictional)", none has a job board, and every link is
 * on a domain reserved for examples. Real roles come from `npm run sync:roles`.
 */

const SOURCE = { text: 'Sample data. This company is made up.' };

interface SampleRole {
  slug: string;
  title: string;
  locations: string[];
  isRemote?: boolean;
  department: string;
  postedDaysAgo: number;
  pay?: FeedPay;
  description: string[];
}

interface SampleCompany {
  name: string;
  slug: string;
  industry: string;
  fundingStage: string | null;
  sizeBand: string | null;
  hqLocation: string;
  roles: SampleRole[];
}

const inr = (minLakh: number, maxLakh: number): FeedPay => ({
  min: minLakh * 100_000,
  max: maxLakh * 100_000,
  currency: 'INR',
  interval: 'year',
});

const GROWTH_GPM = [
  'Lead the product managers who help small merchants sell more through Tidewater.',
  'What you will do:',
  '• Set the roadmap for merchant growth and report on it each quarter',
  '• Coach three product managers',
  '• Work with sales and support on what merchants ask for most',
  'What we look for:',
  '• Experience leading product managers',
  '• Roadmapping and stakeholder management',
];

export const SAMPLE_COMPANIES: SampleCompany[] = [
  {
    name: 'Tidewater Pay (fictional)',
    slug: 'tidewater',
    industry: 'Fintech',
    fundingStage: 'Series B',
    sizeBand: '201-1,000',
    hqLocation: 'Bengaluru, India',
    roles: [
      {
        slug: 'spm-checkout',
        title: 'Senior Product Manager, Checkout',
        locations: ['Bengaluru, India'],
        department: 'Product',
        postedDaysAgo: 2,
        pay: inr(45, 60),
        description: [
          'Own the checkout that small businesses use to take payments.',
          'What you will do:',
          '• Decide what the checkout team builds next and why',
          '• Run pricing and experiment design for new payment methods',
          '• Work in SQL every week to see what merchants actually do',
          'What we look for:',
          '• Five or more years in product, some of it in payments',
          '• Comfort with A/B testing and user research',
        ],
      },
      {
        slug: 'gpm-growth-blr',
        title: 'Group Product Manager, Merchant Growth',
        locations: ['Bengaluru, India'],
        department: 'Product',
        postedDaysAgo: 6,
        description: GROWTH_GPM,
      },
      {
        // The same role posted a second time for another city: shown once, both places listed.
        slug: 'gpm-growth-pune',
        title: 'Group Product Manager, Merchant Growth',
        locations: ['Pune, India'],
        department: 'Product',
        postedDaysAgo: 6,
        description: GROWTH_GPM,
      },
      {
        slug: 'spm-risk',
        title: 'Senior Product Manager, Risk',
        locations: ['Mumbai, India'],
        department: 'Product',
        postedDaysAgo: 9,
        description: [
          'Build the tools that keep fraud low without turning good merchants away.',
          '• Own risk rules and the review queue',
          '• Work with data science on models; SQL is a must',
        ],
      },
      {
        slug: 'staff-eng-payments',
        title: 'Staff Software Engineer, Payments',
        locations: ['Bengaluru, India'],
        department: 'Engineering',
        postedDaysAgo: 4,
        description: [
          'Design the services that move money between banks and merchants.',
          '• Java and Kafka in production',
          '• PostgreSQL at scale',
        ],
      },
    ],
  },
  {
    name: 'Quillstack (fictional)',
    slug: 'quillstack',
    industry: 'Software and SaaS',
    fundingStage: 'Series A',
    sizeBand: '51-200',
    hqLocation: 'Pune, India',
    roles: [
      {
        slug: 'spm-billing',
        title: 'Senior Product Manager, Billing',
        locations: ['Remote, India'],
        isRemote: true,
        department: 'Product',
        postedDaysAgo: 1,
        pay: inr(38, 44),
        description: [
          'Quillstack makes invoicing software for accountants. You will own billing and plans.',
          '• Pricing and packaging for three plans',
          '• Payments and refunds',
          '• Roadmapping with a team of five engineers',
        ],
      },
      {
        slug: 'pm-onboarding',
        title: 'Product Manager, Onboarding',
        locations: ['Pune, India'],
        department: 'Product',
        postedDaysAgo: 12,
        description: [
          'Help new customers send their first invoice within a day of signing up.',
          '• User research with accountants',
          '• Experiment design for the sign-up flow',
        ],
      },
      {
        slug: 'product-designer',
        title: 'Product Designer',
        locations: ['Pune, India'],
        department: 'Design',
        postedDaysAgo: 20,
        description: ['Design the invoice editor.', '• Figma, prototyping and user research'],
      },
    ],
  },
  {
    name: 'Mosaic Freight (fictional)',
    slug: 'mosaic',
    industry: 'Logistics and mobility',
    fundingStage: 'Seed',
    sizeBand: '11-50',
    hqLocation: 'Hyderabad, India',
    roles: [
      {
        slug: 'spm-marketplace',
        title: 'Senior Product Manager, Marketplace',
        locations: ['Bengaluru, India'],
        department: 'Product',
        postedDaysAgo: 3,
        pay: inr(24, 30),
        description: [
          'Match truck owners with loads. You will own pricing for both sides of the marketplace.',
          '• Pricing and experiment design',
          '• SQL for your own analysis',
        ],
      },
      {
        slug: 'ops-analyst',
        title: 'Operations Analyst',
        locations: ['Hyderabad, India'],
        department: 'Operations',
        postedDaysAgo: 15,
        description: ['Keep the daily load board accurate.', '• Excel and SQL'],
      },
    ],
  },
  {
    name: 'Saffron Health (fictional)',
    slug: 'saffron',
    industry: 'Health',
    // Left unknown on purpose, to show how an unknown fact is handled.
    fundingStage: null,
    sizeBand: null,
    hqLocation: 'Bengaluru, India',
    roles: [
      {
        slug: 'spm-care-plans',
        title: 'Senior Product Manager, Care Plans',
        locations: ['Remote'],
        isRemote: true,
        department: 'Product',
        postedDaysAgo: 5,
        description: [
          'Build the care plans that clinics set up for people with long-term conditions.',
          '• Roadmapping with clinical advisers',
          '• User research with patients and nurses',
        ],
      },
      {
        slug: 'director-product',
        title: 'Director of Product',
        locations: ['Bengaluru, India'],
        department: 'Product',
        postedDaysAgo: 25,
        description: [
          'Lead product for Saffron Health across clinics and patients.',
          '• Manage a team of six product managers',
          '• Own pricing with the founders',
        ],
      },
    ],
  },
  {
    name: 'Kettle & Kite (fictional)',
    slug: 'kettle',
    industry: 'Consumer apps',
    fundingStage: 'Series C or later',
    sizeBand: '1,001-5,000',
    hqLocation: 'Singapore',
    roles: [
      {
        slug: 'spm-subscriptions',
        title: 'Senior Product Manager, Subscriptions',
        locations: ['Bengaluru, India'],
        department: 'Product',
        postedDaysAgo: 8,
        pay: { min: 90_000, max: 120_000, currency: 'USD', interval: 'year' },
        description: [
          'Own the subscription that tea drinkers in six countries renew every month.',
          '• Pricing, payments and renewals',
          '• Experiment design; SQL and Tableau for analysis',
        ],
      },
      {
        // Outside India: kept, but never scored for a candidate in India.
        slug: 'pm-growth-sg',
        title: 'Product Manager, Growth',
        locations: ['Singapore'],
        department: 'Product',
        postedDaysAgo: 7,
        description: ['Grow new sign-ups in Southeast Asia.', '• Experiment design'],
      },
    ],
  },
];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Add or refresh the sample companies and their roles. Safe to run again. */
export async function seedSampleRoles(now = new Date()): Promise<{ roles: number }> {
  // Whole days, so running this twice on one day changes nothing.
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  let roles = 0;
  for (const company of SAMPLE_COMPANIES) {
    const { id } = await upsertSampleCompany({
      name: company.name,
      websiteDomain: `${company.slug}.example`,
      industry: company.industry,
      fundingStage: company.fundingStage,
      sizeBand: company.sizeBand,
      hqLocation: company.hqLocation,
      hasIndiaPresence: true,
      sources: {
        industry: SOURCE,
        hq_location: SOURCE,
        has_india_presence: SOURCE,
        ...(company.fundingStage ? { funding_stage: SOURCE } : {}),
        ...(company.sizeBand ? { size_band: SOURCE } : {}),
      },
    });
    const postings: FeedRole[] = company.roles.map((role) => ({
      externalId: role.slug,
      title: role.title,
      locations: role.locations,
      countryCode: null,
      isRemote: role.isRemote ?? false,
      department: role.department,
      employmentType: 'Full-time',
      descriptionText: role.description.join('\n\n'),
      applyUrl: `https://jobs.${company.slug}.example/${role.slug}`,
      postedAt: new Date(today.getTime() - role.postedDaysAgo * DAY_MS),
      updatedAt: null,
      pay: role.pay ?? null,
    }));
    await importManualRoles(id, postings, { now });
    roles += postings.length;
  }
  return { roles };
}
