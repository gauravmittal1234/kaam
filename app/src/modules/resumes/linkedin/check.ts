import type { ResumeSource } from '../types';
import { isListed, skillsNamed } from '../review/skills';
import type { Wanted } from './types';

/**
 * What the AI may say: only what the confirmed profile says. A figure, a name, a tool or a praise
 * word that is not there throws the sentence away, whatever else is good about it.
 */

const UNIT: Record<string, string> = {
  percent: '%',
  'per cent': '%',
  crores: 'crore',
  cr: 'crore',
  lakhs: 'lakh',
  lac: 'lakh',
  thousand: 'k',
  mn: 'million',
  m: 'million',
  bn: 'billion',
};
const FIGURE =
  /(\d+(?:[.,]\d+)*)\s?(%|percent\b|per cent\b|crores?\b|cr\b|lakhs?\b|lac\b|thousand\b|k\b|million\b|mn\b|m\b|billion\b|bn\b|x\b)?/gi;
const figuresIn = (text: string) =>
  [...text.matchAll(FIGURE)].map(([, amount = '', unit = '']) => {
    const said = unit.toLowerCase();
    return `${amount.replace(/,/g, '')}${UNIT[said] ?? said}`;
  });
/** Sizes said in words, and words that praise or raise a person's part in the work. */
const LOADED =
  /\b(doubled|tripled|quadrupled|halved|two|three|four|five|six|seven|eight|nine|ten|dozens?|hundreds?|thousands?|millions?|half|decade|years?|award\w*|expert\w*|certified|guru|ninja|visionary|world-class|renowned|top-performing|best-in-class|leading|founded|co-founded|founder|headed|directed|managed|led|lead|owned|spearheaded|launched|promoted|patent\w*|published|senior|director|vp|chief|head|phd|mba)\b/gi;
const loadedIn = (text: string) =>
  [...text.matchAll(LOADED)].map(([word]) => {
    const said = word.toLowerCase().replace(/s$/, '');
    return said === 'led' ? 'lead' : said;
  });

/** Capitals that are nobody's name. */
const COMMON = new Set(['i', 'linkedin', 'india', 'english']);
const namesIn = (text: string) =>
  [...text.matchAll(/(?<![\p{L}\d])[\p{L}\d][\p{L}\d&.+#'’-]*/gu)]
    .filter(({ 0: word, index }) => {
      if (!/\p{Lu}/u.test(word)) return false;
      const before = text.slice(0, index).trimEnd();
      const opens =
        before === '' || /[.!?:|•\n"“(-]$/.test(before) || /\n\s*$/.test(text.slice(0, index));
      // A word that opens a sentence may have its capital from that. One inside is a name.
      return !(opens && /^\p{Lu}[\p{Ll}'’-]*$/u.test(word));
    })
    .map(([word]) => word.toLowerCase().replace(/[.'’-]+$|['’]s$/g, ''));

const words = (text: string) =>
  new Set(
    [...text.toLowerCase().matchAll(/[\p{L}\d][\p{L}\d&.+#'’-]*/gu)].flatMap(([word]) => [
      word.replace(/[.'’-]+$/g, ''),
      ...word.split(/[-'’.]/),
    ]),
  );

export class Known {
  private readonly figures: Set<string>;
  private readonly loaded: Set<string>;
  private readonly words: Set<string>;
  private readonly skills: string[];

  /** `extra` may be named but proves nothing: a job they want. */
  constructor(source: string, skills: string[] = [], extra = '') {
    this.figures = new Set(figuresIn(source));
    this.loaded = new Set([...loadedIn(source), ...loadedIn(extra)]);
    this.words = words(`${source}\n${skills.join('\n')}\n${extra}`);
    this.skills = [...skills, ...skillsNamed(source)];
  }

  holds(text: string): boolean {
    return (
      figuresIn(text).every((figure) => this.figures.has(figure)) &&
      loadedIn(text).every((word) => this.loaded.has(word)) &&
      namesIn(text).every((name) => this.words.has(name) || COMMON.has(name)) &&
      skillsNamed(text).every((skill) => isListed(skill, this.skills))
    );
  }
}

/** Everything the profile says, one fact a line. What the AI reads and what it is checked against. */
export function profileText(source: ResumeSource): string {
  return [
    ...(source.headline ? [`Headline: ${source.headline}`] : []),
    ...(source.location ? [`City: ${source.location}`] : []),
    ...(source.summary ? [`Summary: ${source.summary}`] : []),
    ...source.experience.flatMap((job, at) => [
      `Job ${at}: ${job.title} at ${job.company}${job.isCurrent ? ' (now)' : ''}${job.startYear ? `, from ${job.startYear}` : ''}${job.endYear && !job.isCurrent ? ` to ${job.endYear}` : ''}`,
      ...job.highlights.map((line, index) => `  ${at}.${index}: ${line}`),
    ]),
    ...source.education.map((one) =>
      ['Studied:', one.degree, one.fieldOfStudy, one.institution].filter(Boolean).join(' '),
    ),
    ...(source.skills.length > 0 ? [`Skills: ${source.skills.join(', ')}`] : []),
  ].join('\n');
}

export const knownOf = (source: ResumeSource, wanted: Wanted) =>
  new Known(profileText(source), source.skills, wanted.roles.join('\n'));

/** A line may be put in other words, but it keeps every figure and gains none. */
export function isSameFact(text: string, original: string, source: ResumeSource): boolean {
  const kept = figuresIn(text).sort().join();
  return (
    kept === figuresIn(original).sort().join() && new Known(original, source.skills).holds(text)
  );
}

/** A result told with an employer's name belongs to that employer, or to the summary. */
export function isRightPlace(text: string, source: ResumeSource): boolean {
  const named = source.experience.filter((job) =>
    text.toLowerCase().includes(job.company.toLowerCase()),
  );
  if (named.length === 0) return true;
  const theirs = new Set(
    figuresIn(
      [source.summary ?? '', ...named.flatMap((job) => [job.title, ...job.highlights])].join('\n'),
    ),
  );
  const years = new Set(named.flatMap((job) => [job.startYear, job.endYear].map(String)));
  return figuresIn(text).every((figure) => theirs.has(figure) || years.has(figure));
}
