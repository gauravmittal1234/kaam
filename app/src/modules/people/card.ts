import type { Engagement } from '@/lib/engagement';
import { companyKey } from '@/lib/company-name';
import { LEVEL_NAMES, levelOf, roleFamilyOf } from '@/modules/matching';
import type { ConfirmedProfile, Preferences } from '@/modules/profile';
import { indiaCityOf } from '@/modules/roles';
import type { PersonCard } from './types';

/**
 * What a hiring team sees of somebody who chose to be found, and all it sees until they say yes.
 * The candidate's own preview is made by this same function, so the two cannot differ.
 *
 * Nothing the person typed is passed on as it is. A job title is rebuilt from a list of words that
 * job titles are made of; a skill is left out when it names them, an employer or a school, or looks
 * like a way to reach them. No name, photo, contact, employer, school, date or sentence is here.
 */

const TITLE_WORDS = new Set(
  (
    'senior sr junior jr lead staff principal associate assistant head director vp svp avp vice president chief officer intern trainee group manager management of and for the ' +
    'ceo cto cfo coo cpo cmo founder cofounder product owner program programme project engineer engineering developer development software backend frontend front back end full stack fullstack mobile android ios web cloud platform infrastructure devops sre site reliability security qa quality test testing automation architect technical tech technology it systems network database ' +
    'sde swe apm gpm bdr sdr hrbp ' +
    'data scientist science analyst analytics machine learning ml ai research researcher business intelligence bi ' +
    'design designer ux ui user experience visual graphic interaction content writer editor copywriter creative ' +
    'marketing growth brand performance digital seo social media communications community partnerships partnership demand generation email events ' +
    'sales account accounts executive key enterprise inside field regional area national representative presales development revenue channel ' +
    'customer success support service services experience onboarding implementation solutions solution consultant consulting advisor specialist expert coordinator administrator ' +
    'finance financial accountant accounting controller tax treasury audit auditor payroll credit risk collections underwriter compliance legal counsel lawyer ' +
    'people hr human resources talent acquisition recruiter recruitment recruiting operations strategy supply chain logistics procurement category planning delivery process ' +
    'payments checkout billing lending merchant consumer b2b b2c saas marketplace fintech ecommerce commerce mobile internal tools pricing search trust safety fraud identity notifications integrations api apis'
  ).split(' '),
);

/** A person's own words, cut into the plain lower-case words they are made of. */
const wordsOf = (text: string) => companyKey(text)?.split(' ') ?? [];
const SMALL = /^(of|and|for|the)$/i;
const FAMILY_TITLE: Record<string, string> = {
  design: 'design',
  legal: 'legal',
  people: 'people and hiring',
  finance: 'finance',
  data: 'data',
  engineering: 'engineering',
  product: 'product',
  marketing: 'marketing',
  customer: 'customer support',
  sales: 'sales',
  operations: 'operations',
};
export const familyName = (family: string | null) =>
  family ? (FAMILY_TITLE[family] ?? null) : null;

/** The title in words any firm uses. What is left over is dropped, so a name cannot slip through. */
export function plainTitle(title: string, employers: string[]): string {
  const names = employers.map((name) => wordsOf(name).join(' ')).filter(Boolean);
  // From the first mark that sets a team or a firm apart, only known words can follow.
  let text = ` ${title.normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
  for (const name of names) {
    text = text.replace(new RegExp(` ${name.split(' ').join(' +')} `, 'giu'), ' ');
  }
  const words = text
    .trim()
    .split(/\s+/)
    .filter((word) => TITLE_WORDS.has(word.toLowerCase()));
  while (words.length > 0 && SMALL.test(words[0] as string)) words.shift();
  while (words.length > 0 && SMALL.test(words[words.length - 1] as string)) words.pop();
  const plain = words.join(' ').slice(0, 80);
  if (roleFamilyOf(plain)) return plain.charAt(0).toUpperCase() + plain.slice(1);
  const family = familyName(roleFamilyOf(title));
  return family
    ? `${LEVEL_NAMES[levelOf(title)]} level, ${family}`
    : 'A kind of work we do not have a word for';
}

const monthsOf = (
  job: ConfirmedProfile['experience'][number],
  now: Date,
): { from: number; to: number } | null => {
  if (job.startYear === null) return null;
  const thisMonth = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const from = job.startYear * 12 + (job.startMonth ? job.startMonth - 1 : 0);
  const to =
    job.isCurrent || job.endYear === null
      ? thisMonth + 1
      : job.endYear * 12 + (job.endMonth ? job.endMonth : 0);
  return to < from ? null : { from, to: Math.min(to, thisMonth + 1) };
};

/** Full years, with jobs held at the same time counted once. Null when a job has no dates. */
function yearsIn(jobs: ConfirmedProfile['experience'], now: Date): number | null {
  const periods = jobs.map((job) => monthsOf(job, now));
  if (periods.length === 0 || periods.some((period) => period === null)) return null;
  let months = 0;
  let reached = -Infinity;
  for (const { from, to } of (periods as { from: number; to: number }[]).sort(
    (a, b) => a.from - b.from,
  )) {
    months += Math.max(0, to - Math.max(from, reached));
    reached = Math.max(reached, to);
  }
  return Math.floor(months / 12);
}

/** Is this a job they hold now? A job with no end is one, and so is one that ends this month. */
export function isHeldNow(
  job: { isCurrent: boolean; endYear: number | null; endMonth: number | null },
  now: Date,
): boolean {
  if (job.isCurrent || job.endYear === null) return true;
  const end = job.endYear * 12 + (job.endMonth ? job.endMonth - 1 : 11);
  return end >= now.getUTCFullYear() * 12 + now.getUTCMonth();
}

const CONTACT = /@|https?:|www\.|\.[a-z]{2,}(\/|$)|\d{6,}|linkedin|github\.|telegram|whatsapp/i;
const SKILL_LONGEST = 40;
/** A shorter first word of a firm's name is too common to say which firm it is. */
const NAME_SHORTEST = 4;

export function plainSkills(
  skills: string[],
  identifying: { fullName: string; employers: string[]; schools: string[] },
): string[] {
  const own = new Set(wordsOf(identifying.fullName).filter((word) => word.length > 1));
  const names = [...identifying.employers, ...identifying.schools]
    .map(wordsOf)
    .filter((words) => words.length > 0);
  return skills
    .filter((skill) => {
      if (CONTACT.test(skill) || skill.length > SKILL_LONGEST) return false;
      const words = wordsOf(skill);
      if (words.some((word) => own.has(word))) return false;
      return !names.some((name) => {
        // The whole name in the skill, or its first telling word: "Tidewater dashboards".
        const [first = ''] = name;
        return (
          ` ${words.join(' ')} `.includes(` ${name.join(' ')} `) ||
          (first.length >= NAME_SHORTEST && !TITLE_WORDS.has(first) && words.includes(first))
        );
      });
    })
    .slice(0, 20);
}

export function cardOf(
  profile: ConfirmedProfile,
  preferences: Preferences,
  { isNoticeShown, now }: { isNoticeShown: boolean; now: Date },
): PersonCard {
  const employers = profile.experience.map((job) => job.company);
  const jobs = [...profile.experience].sort(
    (a, b) =>
      Number(isHeldNow(b, now)) - Number(isHeldNow(a, now)) ||
      (b.startYear ?? 0) - (a.startYear ?? 0) ||
      (b.startMonth ?? 0) - (a.startMonth ?? 0),
  );
  const latest = jobs[0];
  const home = profile.location ? indiaCityOf(profile.location) : null;
  const places = preferences.locations
    .map((place) => indiaCityOf(place))
    .filter((city): city is string => city !== null && city !== home);
  return {
    title: latest ? plainTitle(latest.title, employers) : 'No job on the profile yet',
    family: latest ? roleFamilyOf(latest.title) : null,
    families: [...new Set(jobs.map((job) => roleFamilyOf(job.title)))].filter(
      (family): family is string => family !== null,
    ),
    level: latest ? levelOf(latest.title) : null,
    years: yearsIn(profile.experience, now),
    city: home,
    places: [...new Set(places)].slice(0, 5),
    isOpenToRemote: preferences.isOpenToRemote,
    engagements: preferences.engagements as Engagement[],
    noticeDays: isNoticeShown ? preferences.noticePeriodDays : null,
    skills: plainSkills(
      profile.skills.map((skill) => skill.name),
      {
        fullName: profile.fullName,
        employers,
        schools: profile.education.map((entry) => entry.institution),
      },
    ),
    jobs: jobs.slice(0, 5).map((job) => ({
      title: plainTitle(job.title, employers),
      isNow: isHeldNow(job, now),
      years: yearsIn([job], now),
    })),
  };
}
