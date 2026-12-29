import type { FitLine, PersonCard } from './types';

/** A made-up person, for a page with nobody on it yet. It is always shown as a sample. */
export const SAMPLE_CARD: PersonCard = {
  title: 'Senior Product Manager',
  family: 'product',
  families: ['product'],
  level: 3,
  years: 8,
  city: 'Pune',
  places: ['Bengaluru', 'Mumbai'],
  isOpenToRemote: true,
  engagements: ['full_time'],
  noticeDays: 30,
  skills: ['Payments', 'SQL', 'Roadmaps', 'User research', 'A/B testing'],
  jobs: [
    { title: 'Senior Product Manager', isNow: true, years: 3 },
    { title: 'Product Manager', isNow: false, years: 3 },
    { title: 'Business Analyst', isNow: false, years: 2 },
  ],
};
export const SAMPLE_FIT: { lines: FitLine[]; skills: { name: string; has: boolean }[] } = {
  lines: [
    { topic: 'work', answer: 'yes', text: 'Works in product now' },
    { topic: 'years', answer: 'yes', text: '8 years of work. You ask for 6 to 10' },
    { topic: 'place', answer: 'yes', text: 'Would work in Bengaluru' },
    { topic: 'level', answer: 'yes', text: 'Senior level, like this role' },
  ],
  skills: [
    { name: 'Payments', has: true },
    { name: 'SQL', has: true },
    { name: 'Fraud and risk', has: false },
  ],
};
