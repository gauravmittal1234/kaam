import { roleFamilyOf } from '@/modules/matching';
import type { AddressProvenance, FinderConfidence, FinderDepartment } from '@/ports/email-finder';
import type { RecipientType, SizeTier } from './schema';

/**
 * Which people at a company a pitch for a role should go to. Pure rules: no database, no
 * network and no AI, so the same people always give the same choice, and each says why.
 *
 * Titles come from outside. They are searched for words, never followed.
 */

/** What the rules need to know about a person. */
export interface Findable {
  fullName: string;
  position: string;
  email: string;
  isVerified: boolean;
  provenance: AddressProvenance;
  confidence: FinderConfidence;
}

export interface Choice<T extends Findable = Findable> {
  person: T;
  /** For the candidate, such as "Head of Product at the company; the role is in product". */
  reason: string;
}

// --- Areas of work ---------------------------------------------------------------

const AREAS = {
  engineering: {
    label: 'engineering',
    department: 'it',
    words:
      /\b(engineer(ing|s)?|technology|software|technical|tech|platform|infrastructure|devops|sre|qa|quality assurance|architecture)\b/,
  },
  data: {
    label: 'data',
    department: 'it',
    words: /\b(data|analytics|machine learning|ml|ai|business intelligence)\b/,
  },
  product: {
    label: 'product',
    department: 'product',
    words: /\bproduct\b(?! (engineering|marketing|design|security|support|operations))/,
  },
  design: {
    label: 'design',
    department: 'design',
    words: /\b(design|ux|user experience|creative)\b/,
  },
  marketing: {
    label: 'marketing',
    department: 'marketing',
    words: /\b(marketing|growth|brand|communications|content|seo|demand generation|community)\b/,
  },
  sales: {
    label: 'sales',
    department: 'sales',
    words:
      /\b(sales|pre ?sales|solutions? (engineering|architecture|consulting)|revenue|business development|partnerships?|alliances|commercial)\b/,
  },
  customer: {
    label: 'customer work',
    department: 'support',
    words:
      /\b(customer|client (success|services?)|support|implementation|onboarding|professional services)\b/,
  },
  finance: {
    label: 'finance',
    department: 'finance',
    words:
      /\b(financ\w*|accounting|accounts|controller|tax|treasury|audit|fp&a|payroll|underwriting)/,
  },
  legal: {
    label: 'legal',
    department: 'legal',
    words: /\b(legal|counsel|compliance|regulatory)\b/,
  },
  people: {
    label: 'people and hiring',
    department: 'hr',
    words: /\b(hr|hrbp|human resources|people|talent|recruit\w*|staffing)\b/,
  },
  operations: {
    label: 'operations',
    department: 'operations',
    words:
      /\b(operations|supply chain|logistics|procurement|strategy|program management|facilities)\b/,
  },
} satisfies Record<string, { label: string; department: FinderDepartment; words: RegExp }>;
type Area = keyof typeof AREAS;

/** "VP" and "CTO" written out, punctuation gone, lower case. "FP&A" keeps its sign. */
function plain(title: string): string {
  return title
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/\bsvp\b/g, 'senior vice president')
    .replace(/\bevp\b/g, 'executive vice president')
    .replace(/\bavp\b/g, 'associate vice president')
    .replace(/\bvp\b/g, 'vice president')
    .replace(/\bcto\b/g, 'chief technology officer')
    .replace(/\bceo\b/g, 'chief executive officer')
    .replace(/\bcfo\b/g, 'chief financial officer')
    .replace(/\bcoo\b/g, 'chief operations officer')
    .replace(/\bcmo\b/g, 'chief marketing officer')
    .replace(/\bcro\b/g, 'chief revenue officer')
    .replace(/\bchro\b/g, 'chief human resources officer')
    .replace(/\boperating officer\b/g, 'operations officer')
    .replace(/\bsr\b/g, 'senior')
    .replace(/[^a-z0-9& ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Areas that own a title outright: "Sales Engineering" is sales, "HR Technology" is people. */
const OWNERS: Area[] = ['people', 'sales', 'customer', 'finance', 'legal', 'marketing'];
/** Unless the title leads engineering itself: "Engineering Manager, Growth". */
const LEADS_ENGINEERING =
  /(?<!\b(?:sales|customer|support|solutions?) )\bengineering (manager|director|lead|head)\b|\b(vice president|head|director|manager|lead)( of)? (software |product |platform )?engineering\b|\bchief technology\b/;

function areasOf(title: string): Area[] {
  const text = plain(title);
  const found = (Object.keys(AREAS) as Area[]).filter((area) => AREAS[area].words.test(text));
  if (LEADS_ENGINEERING.test(text)) {
    return found.filter((area) => !OWNERS.includes(area) && area !== 'operations');
  }
  const owned = found.some((area) => OWNERS.includes(area));
  return found.filter(
    (area) =>
      !(area === 'engineering' && owned) &&
      // "People Operations" and "Sales Operations" belong to people and to sales.
      !(area === 'operations' && found.length > 1),
  );
}

const FAMILY_AREA: Record<string, Area> = {
  design: 'design',
  legal: 'legal',
  people: 'people',
  finance: 'finance',
  data: 'data',
  engineering: 'engineering',
  product: 'product',
  marketing: 'marketing',
  customer: 'customer',
  sales: 'sales',
  operations: 'operations',
  retail: 'operations',
  hospitality: 'operations',
  health: 'operations',
};

/** The kind of role as matching reads it, but engineers who sell or support belong to that team. */
function areaOfRole(title: string, department: string | null): Area | null {
  const text = plain(title);
  if (/\b(sales|solutions?|pre ?sales) (engineer|architect|consultant)/.test(text)) return 'sales';
  if (/\b(customer|support) engineer/.test(text)) return 'customer';
  const family = roleFamilyOf(title);
  if (family && FAMILY_AREA[family]) return FAMILY_AREA[family];
  return areasOf(title)[0] ?? (department ? (areasOf(department)[0] ?? null) : null);
}

/** Leaders of a second area who also hire for the first. */
const ALSO_LED_BY: Partial<Record<Area, Area>> = { data: 'engineering', design: 'product' };

// --- Level -----------------------------------------------------------------------

/** "Manager" in these says what somebody looks after, not that they lead people. */
const MANAGES_WORK =
  /\b(product|program|programme|project|account|brand|community|content|social media|customer success|success|relationship|category|campaign|delivery|partnerships?|business development|territory|case|office|client) manager\b/;

const RANK = {
  none: 0,
  lead: 3,
  manager: 4,
  seniorManager: 5,
  head: 6,
  vicePresident: 7,
  chief: 8,
};

/** How far up a title is. `leads` is whether its holder has a team. */
function levelOfTitle(title: string): { rank: number; leads: boolean } {
  const text = plain(title);
  const at = (rank: number, leads = true) => ({ rank, leads });
  if (/\bchief of staff\b/.test(text)) return at(RANK.none, false);
  if (/\b(assistant|deputy|associate) (\w+ )?manager\b/.test(text)) return at(RANK.none, false);
  if (/\bchief\b|\b(co )?founder\b|\bmanaging director\b/.test(text)) return at(RANK.chief);
  if (/\b(associate|assistant) vice president\b/.test(text)) return at(RANK.head);
  if (/\bvice president\b/.test(text)) return at(RANK.vicePresident);
  if (/\bassociate director\b/.test(text)) return at(RANK.seniorManager);
  if (/\b(head|director|general manager)\b/.test(text)) return at(RANK.head);
  if (/\bgroup (\w+ )?manager\b/.test(text)) return at(RANK.seniorManager);
  if (/\bmanager\b/.test(text) && !MANAGES_WORK.test(text)) {
    return at(/\bsenior\b/.test(text) ? RANK.seniorManager : RANK.manager);
  }
  if (/\b(staff|principal)\b/.test(text)) return at(RANK.lead, false);
  if (/\blead(er)?\b(?! generation)/.test(text)) return at(RANK.lead);
  return at(RANK.none, false);
}

/** Not in the job now, or not the person but somebody near them. */
const NOT_THEM =
  /\b(former|formerly|ex|past|previous|previously|retired|until|alumni|advis[eo]r|board|investor|intern|trainee|apprentice|student|freelance|consultant|volunteer|ambassador|executive assistant|personal assistant|assistant to|ea to|founders? office|office of)\b/;

const ELSEWHERE =
  /\b(emea|europe|european|united kingdom|americas?|north america|usa|united states|canada|latam|brazil|germany|france|dach|nordics|middle east|mena|africa|australia|anz|japan|korea|china|singapore|southeast asia|israel)\b/i;
/** Only in capitals: "us" and "eu" are also parts of ordinary words. */
const ELSEWHERE_SHORT = /\b(US|UK|EU|UAE)\b/;
const COVERS_INDIA =
  /\b(india|apac|asia pacific|global|worldwide|bengaluru|bangalore|mumbai|delhi|gurgaon|gurugram|noida|hyderabad|pune|chennai)\b/i;

function couldBe(position: string): boolean {
  if (NOT_THEM.test(plain(position))) return false;
  const isElsewhere = ELSEWHERE.test(position) || ELSEWHERE_SHORT.test(position);
  return !isElsewhere || COVERS_INDIA.test(position);
}

// --- The post --------------------------------------------------------------------

const REPORTS_TO =
  /\b[Rr]eport(?:s|ing)?(?: directly)? (?:in)?to\s*:?\s+(?:(?:the|our|an?)\s+)?([A-Z][A-Za-z&/,'’ -]{1,100})/g;
/** Where a title stops: "…, you will", "… and work with", "… who", "… based in". */
const TITLE_ENDS =
  /,?\s+(?:and (?=[a-z])|you\b|who\b|where\b|with\b|based\b|this\b|while\b|to\b|as\b|in\b|for\b|at\b|on\b|is\b|will\b)|\s*[,-]\s*$/;

/** The title a post says the role reports to ("Reporting to the Director of Sales Engineering"). */
export function preferredTitleIn(text: string): string | null {
  for (const match of text.matchAll(REPORTS_TO)) {
    const after = match[1] as string;
    const end = TITLE_ENDS.exec(after);
    const title = (end ? after.slice(0, end.index) : after).replace(/[\s,/-]+$/, '').trim();
    if (title.length > 80 || title.split(/\s+/).length > 9) continue;
    if (levelOfTitle(title).leads) return title;
  }
  return null;
}

const TITLE_FILLER = new Set(['of', 'the', 'and', '&', 'for', 'officer']);
const words = (title: string) =>
  plain(title)
    .split(' ')
    .filter((word) => word && !TITLE_FILLER.has(word));

function matchesTitle(position: string, preferred: string): boolean {
  const held = new Set(words(position));
  const wanted = words(preferred);
  return wanted.length > 0 && wanted.every((word) => held.has(word));
}

export interface RoleReading {
  area: Area | null;
  rank: number;
  preferredTitle: string | null;
  /** Words of the title that say what the work is about: "payments", "checkout". */
  topics: string[];
}

const GENERAL_WORDS = new Set(
  'senior junior lead staff principal associate assistant manager director head vice president chief engineer engineering developer software analyst specialist executive product designer design marketing sales customer success support data scientist finance operations india remote with team group officer hybrid contract development management founder'.split(
    ' ',
  ),
);

export function readRole(role: {
  title: string;
  department: string | null;
  descriptionText: string;
}): RoleReading {
  return {
    area: areaOfRole(role.title, role.department),
    rank: levelOfTitle(role.title).rank,
    preferredTitle: preferredTitleIn(role.descriptionText),
    topics: words(role.title).filter((word) => word.length >= 4 && !GENERAL_WORDS.has(word)),
  };
}

// --- Whom to look for --------------------------------------------------------------

export type FoundType = Exclude<RecipientType, 'careers_inbox'>;

/** In the order they are looked for. The founder is written to only at a small company. */
export function typesToFind(tier: SizeTier | null): FoundType[] {
  return tier === 'small' ? ['founder', 'hiring_manager'] : ['hiring_manager', 'recruiter'];
}

/** The departments that could hold this person. Empty: the role does not say enough to look. */
export function lookupsFor(type: FoundType, role: RoleReading): FinderDepartment[] {
  if (type === 'recruiter') return ['hr'];
  if (type === 'founder') return ['executive'];
  if (role.preferredTitle) {
    const area = areasOf(role.preferredTitle)[0];
    if (area) return [AREAS[area].department];
    if (isTopExecutive(role.preferredTitle)) return ['executive'];
  }
  return role.area ? [AREAS[role.area].department] : [];
}

// --- Whom to choose ----------------------------------------------------------------

function rank<T extends Findable>(
  people: T[],
  judge: (person: T) => { score: number; reason: string } | null,
): Choice<T>[] {
  return people
    .flatMap((person) => {
      const verdict = couldBe(person.position) ? judge(person) : null;
      return verdict ? [{ person, ...verdict }] : [];
    })
    .map((item) => ({
      ...item,
      score:
        item.score +
        (COVERS_INDIA.test(item.person.position) ? 2 : 0) +
        (item.person.isVerified ? 1 : 0) +
        (item.person.provenance === 'web' ? 0.5 : 0) +
        (item.person.confidence === 'high' ? 0.5 : 0),
    }))
    .sort((a, b) => b.score - a.score || (a.person.email < b.person.email ? -1 : 1))
    .map(({ person, reason }) => ({ person, reason }));
}

/** Somebody who leads the role's own area from above it. Nobody, rather than a poor guess. */
export function chooseHiringManagers<T extends Findable>(
  role: RoleReading,
  people: T[],
  tier: SizeTier | null,
): Choice<T>[] {
  // Close to the work at a large company; at a small one the head of the area does the hiring.
  const usual = tier === 'small' ? RANK.chief : tier === 'large' ? RANK.seniorManager : RANK.head;
  const ideal = Math.max(usual, role.rank + 1);
  return rank(people, ({ position }) => {
    const level = levelOfTitle(position);
    const named = role.preferredTitle !== null && matchesTitle(position, role.preferredTitle);
    if (named) {
      return {
        score: 20 - Math.abs(level.rank - ideal) / 10,
        reason: `${position} at the company; the post says the role reports to the ${role.preferredTitle}`,
      };
    }
    if (!role.area || !level.leads || level.rank <= role.rank) return null;
    const areas = areasOf(position);
    const leadsIt = areas.includes(role.area);
    const alsoLeads = ALSO_LED_BY[role.area];
    if (!leadsIt && !(alsoLeads && areas.includes(alsoLeads))) return null;
    const held = new Set(words(position));
    const shared = role.topics.filter((topic) => held.has(topic)).length;
    // "Director of Product, Growth" leads another part of product than checkout.
    const area = AREAS[role.area].words;
    const isOtherPart =
      shared === 0 &&
      [...held].some(
        (word) =>
          word.length >= 4 &&
          !GENERAL_WORDS.has(word) &&
          !area.test(word) &&
          !COVERS_INDIA.test(word),
      );
    return {
      score:
        (leadsIt ? 2 : 0) +
        Math.min(shared, 2) * 2 -
        (isOtherPart ? 1 : 0) -
        Math.abs(level.rank - ideal),
      reason: `${position} at the company; the role is in ${AREAS[role.area].label}`,
    };
  });
}

const HIRES = /\b(recruit\w*|talent acquisition|talent partner|sourcer|hiring|staffing)\b/;
const OTHER_HR = /\b(payroll|learning|training|benefits|facilities|administrat\w*)\b/;
const TECHNICAL: (Area | null)[] = ['engineering', 'data', 'product', 'design'];

export function chooseRecruiters<T extends Findable>(role: RoleReading, people: T[]): Choice<T>[] {
  return rank(people, ({ position }) => {
    const text = plain(position);
    if (!areasOf(position).includes('people') || OTHER_HR.test(text)) return null;
    const hires = HIRES.test(text);
    let score = hires ? 5 : 0;
    if (/\btech(nical)?\b/.test(text)) score += TECHNICAL.includes(role.area) ? 1 : -1;
    if (/\b(campus|university|graduate)\b/.test(text)) score -= 2;
    return {
      score,
      reason: `${position} at the company; ${hires ? 'hiring is their work' : 'works in HR'}`,
    };
  });
}

const FOUNDER = /\b(co ?)?founder\b/;
const isTopExecutive = (position: string) =>
  FOUNDER.test(plain(position)) ||
  /\b(chief executive|managing director|chief)\b/.test(plain(position));

export function chooseFounders<T extends Findable>(people: T[]): Choice<T>[] {
  return rank(people, ({ position }) => {
    const text = plain(position);
    const founder = FOUNDER.test(text);
    const chief = /\bchief executive\b/.test(text);
    if (!founder && !chief && !/\bmanaging director\b/.test(text)) return null;
    return {
      score: (founder ? 6 : 0) + (chief ? 3 : 0),
      reason: `${position} at the company, which is small`,
    };
  });
}
