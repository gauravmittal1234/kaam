import { remember } from './remember';
import { familyByName } from './title-words';

/** The kind of work and the level a job title names, by fixed rules. */

/** Checked in order; the first that fits wins, so the narrower kinds come first. */
const FAMILIES: [string, RegExp][] = [
  [
    'design',
    /\b(designer|ux|ui|user experience|design (lead|manager|director)|head of design|illustrator|creative director)\b/,
  ],
  ['legal', /\b(legal|counsel|attorney|paralegal|compliance)\b/],
  [
    'people',
    /\b(recruit(er|ing|ment)|talent|hr|hrbp|human resources|people (ops|operations|partner))\b/,
  ],
  [
    'finance',
    /\b(financ\w*|accountant|accounting|controller|tax|treasury|audit\w*|fp&a|payroll|collections|underwrit\w*)/,
  ],
  [
    'data',
    /\b(data scien\w*|data analy\w*|analytics|analyst|machine learning|ml|business intelligence|bi)\b/,
  ],
  [
    'engineering',
    /\b(engineer\w*|developer|sde|sdet|swe|mts|member of technical staff|programmer|architect|devops|sre|qa|tester|tech(nical)? lead|(development|test|automation) lead|(technical|functional) consultant|technical (specialist|manager)|tech specialist|scrum master)\b/,
  ],
  [
    'product',
    /\b(product (manager|owner|lead|management|ops|operations|director|head)|(head|director|vp|chief) of product|vp,? product|chief product|group product|apm|gpm)\b/,
  ],
  ['marketing', /\b(marketing|growth|brand|content|seo|communications|demand gen\w*|community)\b/],
  [
    'customer',
    /\b(customer (success|support|experience|service)|support|implementation|onboarding|technical account)\b/,
  ],
  [
    'sales',
    /\b(sales|account (executive|manager|director)|key accounts? manage\w*|kam|business development|bdr|sdr|partnerships?|revenue|pre-?sales)\b/,
  ],
  [
    'operations',
    /\b(operations|program manager|project manager|chief of staff|strategy|supply chain|logistics|procurement)\b/,
  ],
  // The people who keep an employer's systems running: IT services firms hire thousands.
  [
    'engineering',
    /\badministrator\b.*\b(linux|windows|network\w*|cloud|azure|aws|gcp|sap|servicenow|kubernetes|database|sql|security|automation|microsoft|vmware|storage|server|desk side)\b|\b(system|network|database|server|cloud|linux|windows|salesforce|security) admin(istrator)?\b/,
  ],
  ['operations', /\b((project|delivery|process|track) (lead|manager)|service desk|configurator)\b/],
];

/**
 * Health care is asked last, so that a hospital's sales, HR or operations stays what it is and
 * only a title no other rule knows becomes health care.
 */
const HEALTH =
  /\b(nurs(e|es|ing)|phlebo\w*|pharmacists?|pharmacy|lab(oratory)? (technician|technologist|assistant)|patholog\w*|radiograph\w*|radiolog\w*|sonograph\w*|optometrists?|physiotherap\w*|dentists?|dental|physicians?|doctors?|revenue cycle|rcm specialist|prior authori[sz]ation|provider enrol+ment|(associate|professional|expert|deputy),? (coding|rcm)|health (officer|worker)|medical (officer|coder|coding|billing|biller|transcription\w*|records)|(ward|patient|home care|nursing) attendant|ward boy|care ?giver|patient care|paramedics?|dieti[ct]ian|anm|gnm|dmlt)\b/;

/** "SDE3" and "SDE-3" are "sde 3": one spelling for every rule below. */
export const spacedTitle = (title: string) =>
  title
    .toLowerCase()
    .replace(/\b(senior|lead)(?=(?:administrator|engineer|developer|consultant|analyst)\b)/g, '$1 ')
    .replace(/\b(sde|sdet|swe|mts)[-_]?(?=[1-5iv]+\b)/g, '$1 ');

export const roleFamilyOf = remember((title): string | null => {
  // Names used in India come first: an "accounts executive" is not an account executive.
  const named = familyByName(title);
  if (named && named !== 'health') return named;
  const text = spacedTitle(title);
  for (const [family, pattern] of FAMILIES) if (pattern.test(text)) return family;
  const anywhere = familyByName(title, true);
  if (anywhere && anywhere !== 'health') return anywhere;
  return anywhere ?? named ?? (HEALTH.test(text) ? 'health' : null);
});

export const LEVEL_NAMES = [
  'Internship',
  'Junior',
  'Mid',
  'Senior',
  'Lead or staff',
  'Director',
  'Executive',
] as const;

const LEVELS: [number, RegExp][] = [
  [6, /\b(vp|svp|evp|vice president|chief|c[eotfmp]o|general manager)\b/],
  [5, /\b(director|head of|head)\b/],
  [4, /\b(lead|staff|principal|group|engineering manager)\b/],
  // A graduate engineer trainee or management trainee has a full-time job.
  [0, /\b(intern|internship|apprentice|(summer|industrial) trainee)\b/],
  [3, /\b(senior|sr|architect)\b/],
  [
    1,
    /\b(junior|jr|associate|assistant(?! manager)|entry|trainee|graduate|fresher|campus[- ]beginner)\b/,
  ],
];

/**
 * The number after the name of a job: "SDE 3", "Software Engineer II", "Analyst (III)". Not a
 * number of years, openings or anything else that is counted.
 */
const NUMBERED =
  /\b(?:sde|sdet|swe|mts|engineer|developer|programmer|analyst|scientist|designer|manager|consultant|specialist|tester|accountant|writer|pm|qa|(?:in|of) test|technical staff) ?[-–—,(/]? ?(iii|ii|iv|i|v|[1-5])\b(?! ?(?:[-–—+.,/]|to\b) ?\d| ?\+| ?(?:years?|yrs?|months?|days?|positions?|openings?|roles?|vacanc\w+|x|shifts?)\b)/;
/** "Software Engineer, Payments III": Roman, and the last word. */
const NUMBERED_LAST = /\b(?:engineer|developer|analyst|scientist|designer)\b.* (iii|ii|iv)\)?$/;
const LEVEL_OF_NUMBER: Record<string, number> = {
  ...{ i: 1, ii: 2, iii: 3, iv: 4, v: 4 },
  ...{ 1: 1, 2: 2, 3: 3, 4: 4, 5: 4 },
};

/** 0 (internship) to 6 (executive). A title with no level word or number is mid (2). */
export function levelOf(title: string): number {
  const text = spacedTitle(title).replace(/\s+/g, ' ').trim();
  // Here "staff" is everybody, not a level.
  const words = text
    .replace(/\bmembers? of (?:the )?technical staff\b/, 'mts')
    .replace(/\bstaff (?=nurs(?:e|es|ing)\b)|\bnursing staff\b/, 'nurse ');
  for (const [level, pattern] of LEVELS) if (pattern.test(words)) return level;
  const number = (NUMBERED.exec(words) ?? NUMBERED_LAST.exec(words))?.[1];
  return number === undefined ? 2 : (LEVEL_OF_NUMBER[number] ?? 2);
}
