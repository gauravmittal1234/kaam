import { datesOf, jobKeys } from '../build';
import { figureOf, figureStrength, strongestLines } from '../figures';
import { askedSkills, isListed, isSame, speaksOf } from '../review/skills';
import type { ResumeSource } from '../types';
import { ABOUT_MAX, ABOUT_OPENING, HEADLINE_MAX, type Demand, type Wanted } from './types';

/**
 * A LinkedIn profile written by plain rules from the confirmed profile: it is there before any AI is
 * asked, and stands wherever the AI's words do not pass. Safe to import from client components.
 */

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const ended = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);
/** Whole words only, within the room there is. */
export function cut(text: string, most: number): string {
  if (text.length <= most) return text;
  const short = text.slice(0, most + 1);
  return short.slice(0, short.lastIndexOf(' ')).replace(/[\s,;|·-]+$/, '');
}

export interface PlainJob {
  key: string;
  title: string;
  company: string;
  dates: string | null;
  isCurrent: boolean;
  /** Strongest first. */
  lines: string[];
}
export function jobsOf(source: ResumeSource): PlainJob[] {
  const keys = jobKeys(source.experience);
  return source.experience.map((job, index) => ({
    key: keys[index]!.key,
    title: job.title,
    company: job.company,
    dates: datesOf(job),
    isCurrent: job.isCurrent,
    lines: job.highlights
      .map((text, at) => ({ text: tidy(text), at, strength: figureStrength(text) }))
      .sort((a, b) => b.strength - a.strength || a.at - b.at)
      .map(({ text }) => text),
  }));
}
export const asText = (lines: string[]) => lines.map((line) => `• ${line}`).join('\n');

/** How many of the postings ask for each skill, most asked first. */
export function countAsked(postings: string[], own: string[]): Demand {
  const skills: Demand['skills'] = [];
  for (const posting of postings) {
    for (const name of askedSkills(posting, own)) {
      const known = skills.find((skill) => isSame(skill.name, name));
      if (known) known.count += 1;
      else skills.push({ name, count: 1 });
    }
  }
  return { jobs: postings.length, skills: skills.sort((a, b) => b.count - a.count).slice(0, 30) };
}

/** Their skills with what jobs ask for first, and what jobs ask for that they have not listed. */
export function skillPlan(source: ResumeSource, demand: Demand) {
  const lines = source.experience.flatMap((job) => job.highlights);
  const countOf = (name: string) =>
    demand.skills.find((asked) => isSame(asked.name, name))?.count ?? 0;
  const own = source.skills
    .map((name, at) => ({
      name,
      at,
      count: countOf(name),
      isShown: lines.some((line) => speaksOf(line, name)),
    }))
    .sort((a, b) => b.count - a.count || Number(b.isShown) - Number(a.isShown) || a.at - b.at);
  return {
    asked: own.filter(({ count }) => count > 0),
    rest: own.filter(({ count }) => count === 0),
    missing: demand.skills.filter(({ name }) => !isListed(name, source.skills)).slice(0, 8),
  };
}
export type SkillPlan = ReturnType<typeof skillPlan>;

export interface Offered {
  name: string;
  text: string;
  /** Something to know before it is used. */
  care?: string;
}

const currentJob = (source: ResumeSource) =>
  source.experience.find((job) => job.isCurrent) ?? source.experience[0];
/** "Cut" stays a word of its own; "UPI" and "I" keep their capitals. */
const small = (text: string) =>
  /^\p{Lu}\p{Ll}/u.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;

/** Up to three headlines that do different things. */
export function plainHeadlines(source: ResumeSource, wanted: Wanted, demand: Demand): Offered[] {
  const job = currentJob(source);
  const title = job?.title ?? source.headline ?? wanted.roles[0] ?? '';
  const plan = skillPlan(source, demand);
  const skills = [...plan.asked, ...plan.rest].slice(0, 4).map(({ name }) => name);
  const jobs = source.experience.map((one) => ({ points: one.highlights }));
  const [best] = strongestLines(jobs);
  const result = best ? tidy(jobs[best.job]!.points[best.point]!).replace(/\.$/, '') : null;
  const from = best ? source.experience[best.job]! : null;
  const next = wanted.roles.find((role) => role.toLowerCase() !== title.toLowerCase());
  const offers: (Offered | null)[] = [
    title && skills.length > 0
      ? {
          name: 'Title and skills',
          text: cut(`${title} | ${skills.join(', ')}`, HEADLINE_MAX),
        }
      : null,
    result && from
      ? {
          name: 'Your best result',
          text: cut(`${from.title} at ${from.company} | ${result}`, HEADLINE_MAX),
        }
      : null,
    title && next
      ? {
          name: 'What you want next',
          text: cut(`${title} | Looking for ${next} roles`, HEADLINE_MAX),
          care: 'It says you are looking. Skip it if your employer should not know.',
        }
      : null,
    source.headline
      ? { name: 'As on your profile', text: cut(source.headline, HEADLINE_MAX) }
      : null,
  ];
  return (
    offers
      .filter((offer) => offer !== null)
      .filter(({ text }, index, all) => all.findIndex((other) => other.text === text) === index)
      // The first one is picked for them, so it never tells an employer that they are looking.
      .slice(0, 3)
      .sort((one, other) => Number(Boolean(one.care)) - Number(Boolean(other.care)))
  );
}

export function plainAbout(source: ResumeSource, demand: Demand): string {
  const job = currentJob(source);
  const points = source.experience.map((one) => ({ points: one.highlights }));
  const best = strongestLines(points).slice(0, 4);
  const plan = skillPlan(source, demand);
  const skills = [...plan.asked, ...plan.rest].slice(0, 10).map(({ name }) => name);
  const summary = tidy(source.summary ?? '');
  const lines = best.map(({ job: at, point }) => ({
    text: ended(tidy(points[at]!.points[point]!)),
    company: source.experience[at]!.company,
    title: source.experience[at]!.title,
  }));
  const [first] = lines;
  const opening =
    summary && first && figureStrength(summary.slice(0, ABOUT_OPENING)) < 2
      ? `As ${first.title} at ${first.company} I ${small(first.text)}`
      : null;
  const intro = summary || (job ? `I am a ${job.title} at ${job.company}.` : '');
  const parts = [
    // A result inside what shows before "see more", when their own words hold none.
    opening && opening.length + intro.length < ABOUT_OPENING * 3 ? `${opening}\n\n${intro}` : intro,
    lines.length > (opening ? 1 : 0)
      ? `Work I can talk about:\n${lines
          .slice(opening ? 1 : 0)
          .map(({ text, company }) => `• ${text.replace(/\.$/, '')} (${company})`)
          .join('\n')}`
      : '',
    skills.length > 0 ? `What I work with: ${skills.join(', ')}.` : '',
    'The best way to reach me is a message here.',
  ];
  return cut(parts.filter(Boolean).join('\n\n'), ABOUT_MAX);
}

// --- what is good about a text, and what it lacks --------------------------------------

export interface Reason {
  isGood: boolean;
  text: string;
}
const listed = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const STOP = new Set(['of', 'and', 'the', 'for', 'in', 'to', 'a']);
/** Whether a text names a job, in any order of its words: "Manager, Product" for "Product Manager". */
export function namesRole(text: string, role: string): boolean {
  const said = new Set(text.toLowerCase().match(/[\p{L}\d+#]+/gu) ?? []);
  const words = (role.toLowerCase().match(/[\p{L}\d+#]+/gu) ?? []).filter(
    (word) => !STOP.has(word),
  );
  return words.length > 0 && words.every((word) => said.has(word));
}

function common(text: string, wanted: Wanted, demand: Demand, most: number): Reason[] {
  const role = wanted.roles.find((one) => namesRole(text, one));
  const asked = demand.skills.filter(({ name }) => speaksOf(text, name)).slice(0, most);
  const figure = figureOf(text);
  return [
    ...(wanted.roles.length > 0
      ? [
          role
            ? { isGood: true, text: `Names ${role}, a job you want.` }
            : { isGood: false, text: `Does not name ${wanted.roles[0]}, the job you want.` },
        ]
      : []),
    ...(demand.skills.length > 0
      ? [
          asked.length > 0
            ? {
                isGood: true,
                text: `Shows ${listed(asked.map(({ name }) => name))}, which jobs that fit you ask for.`,
              }
            : { isGood: false, text: 'Names no skill that the jobs that fit you ask for.' },
        ]
      : []),
    figure
      ? { isGood: true, text: `Has a number people remember: ${figure}.` }
      : { isGood: false, text: 'Has no number in it.' },
  ];
}

export function judgeHeadline(text: string, wanted: Wanted, demand: Demand): Reason[] {
  const said = tidy(text);
  return [
    ...common(said, wanted, demand, 3),
    ...(said.length > HEADLINE_MAX
      ? [{ isGood: false, text: `Too long by ${said.length - HEADLINE_MAX} characters.` }]
      : said.length < 40
        ? [{ isGood: false, text: `Uses ${said.length} of ${HEADLINE_MAX} characters.` }]
        : []),
  ];
}

export function judgeAbout(text: string, wanted: Wanted, demand: Demand): Reason[] {
  const said = text.trim();
  const opening = said.slice(0, ABOUT_OPENING);
  return [
    figureStrength(opening) > 0
      ? { isGood: true, text: 'A result shows before “see more”.' }
      : { isGood: false, text: 'No result shows before “see more”.' },
    ...common(said, wanted, demand, 4).filter(({ text: why }) => !why.includes('number')),
    /\b(I|my|me)\b/i.test(said)
      ? { isGood: true, text: 'Speaks as you: “I”.' }
      : { isGood: false, text: 'Does not speak as you. Write “I”.' },
    ...(said.length > ABOUT_MAX
      ? [{ isGood: false, text: `Too long by ${said.length - ABOUT_MAX} characters.` }]
      : said.length < 300
        ? [{ isGood: false, text: `Short: ${said.length} of ${ABOUT_MAX} characters.` }]
        : []),
  ];
}
