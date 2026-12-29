/** The made-up jobs of "How Rolish works", and how they sort. Only for that page. */

export const SKILLS = ['SQL', 'Pricing', 'User research', 'Payments'] as const;
export type Skill = (typeof SKILLS)[number];
export type City = 'Bengaluru' | 'Pune' | 'Remote';

export interface TryJob {
  id: string;
  title: string;
  company: string;
  city: City;
  /** Lakh a year. */
  pay: number;
  needs: readonly Skill[];
}

const JOBS: readonly TryJob[] = [
  {
    id: 'onboarding',
    title: 'Product Manager, New customers',
    company: 'Papaya Pay',
    city: 'Bengaluru',
    pay: 38,
    needs: ['SQL', 'Payments'],
  },
  {
    id: 'pricing',
    title: 'Product Manager, Pricing',
    company: 'Tall Tree',
    city: 'Remote',
    pay: 34,
    needs: ['Pricing', 'SQL'],
  },
  {
    id: 'research',
    title: 'Product Manager, Clinics',
    company: 'Neem Health',
    city: 'Pune',
    pay: 28,
    needs: ['User research'],
  },
  {
    id: 'growth',
    title: 'Senior Product Manager, Plans',
    company: 'Kite and Co',
    city: 'Bengaluru',
    pay: 42,
    needs: ['Pricing', 'User research'],
  },
];

const list = (words: readonly string[]) => words.join(' and ');

/** Best fit first: skills count for 50, the place and the pay for 15 each. All are the same kind of work. */
export function rankJobs(wants: { skills: readonly Skill[]; city: City; pay: number }) {
  return JOBS.map((job) => {
    const has = job.needs.filter((need) => wants.skills.includes(need));
    const lacks = job.needs.filter((need) => !wants.skills.includes(need));
    const isPlace = job.city === wants.city;
    const isPay = job.pay >= wants.pay;
    const score =
      20 + Math.round((has.length / job.needs.length) * 50) + (isPlace ? 15 : 0) + (isPay ? 15 : 0);
    const why =
      has.length === 0
        ? `Asks for ${list(job.needs)}`
        : lacks.length === 0
          ? `Asks for ${list(job.needs)}. You have ${has.length > 1 ? 'both' : 'it'}`
          : `You have ${list(has)}. It also asks for ${list(lacks)}`;
    return { ...job, score, hasAll: lacks.length === 0, why };
  }).sort((a, b) => b.score - a.score || JOBS.indexOf(a) - JOBS.indexOf(b));
}
