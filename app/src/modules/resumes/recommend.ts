import type { Facts } from './layout/facts';
import { linesOf, proofOf } from './layout/facts';
import { roleOf } from './templates';
import type { ResumeFormat } from './types';

/**
 * The types that suit a person best, each with the fact of theirs that says so. Plain rules, in
 * the order a careful friend would ask: what is this for, what is unusual, what is strong.
 */
export interface Advice {
  format: ResumeFormat;
  reason: string;
}

const has = (words: string) => new RegExp(`(?:^|[^\\p{L}])(?:${words})(?![\\p{L}])`, 'iu');
const SERVICE = has(
  'indian (?:army|navy|air force|coast guard)|army|navy|air force|colonel|lieutenant|squadron leader|havildar|subedar|naik|wing commander|short service',
);
const LICENSED = has(
  'nurse|nursing|midwife|pharmacist|physiotherapist|doctor|dentist|teacher|pilot|electrician|driver|paramedic|radiographer',
);
const RESEARCH = has(
  'professor|lecturer|postdoc(?:toral)?|research (?:fellow|scholar|associate)|ph\\.?d|scientist \\w',
);
const SALES = has(
  'sales|business development|account (?:manager|executive)|collections|relationship manager',
);
const FREELANCE = has('freelance|freelancer|self-?employed|independent|contractor');
const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

export function recommend(facts: Facts): Advice[] {
  const { jobs, special, aim, now } = facts;
  const found: Advice[] = [];
  const add = (format: ResumeFormat, reason: string) => {
    if (!found.some((one) => one.format === format)) found.push({ format, reason });
  };
  const words = [facts.headline, ...jobs.map((job) => `${job.title}, ${job.company ?? ''}`)]
    .filter(Boolean)
    .join('\n');
  const latest = [facts.headline, jobs[0]?.title].filter(Boolean).join('\n');
  const lines = linesOf(jobs);
  const counted = lines.filter((line) => line.figure !== null).length;
  const starts = jobs.flatMap((job) => (job.start === null ? [] : [job.start]));
  const years = starts.length > 0 ? (now - Math.min(...starts)) / 12 : 0;
  const ends = jobs.flatMap((job) => (job.isCurrent ? [now] : job.end === null ? [] : [job.end]));
  const away = ends.length > 0 ? now - Math.max(...ends) : 0;

  if (aim) {
    const shown = proofOf(jobs, aim.asks, { most: aim.asks.length, each: 1 }).length;
    if (shown >= 2) {
      add(
        'targeted',
        `You are aiming at ${aim.title} at ${aim.company}, and ${shown} of the things they ask for are in your lines.`,
      );
    }
  }
  if (special.pause.dates || away >= 8) {
    add(
      'returner',
      special.pause.dates
        ? 'You wrote about a break. Here it has its own place, so nobody has to guess.'
        : `Your last job ended about ${plural(Math.round(away), 'month')} ago. This one says you are ready first.`,
    );
  }
  if (SERVICE.test(words)) {
    add('defence', 'You have served. This one says what each post means in a company.');
  }
  if (special.licences.length > 0 || LICENSED.test(latest)) {
    add('licence', 'Your work needs a licence, and that is the first thing a reader checks.');
  }
  if (special.publications.length > 1 || RESEARCH.test(latest)) {
    add('academic', 'You research or teach, where the full list is expected.');
  }
  if (jobs.length === 0 || years < 1.5) {
    if (facts.studies.length > 0) {
      add(
        'starter',
        jobs.length === 0
          ? 'You have no job on your profile yet, so study and projects go first.'
          : 'You are in your first years of work, so study and projects still count.',
      );
      add('campus', 'For a college placement: marks in a table, one page.');
    }
  }
  if (special.targets.length > 0 || (SALES.test(latest) && counted > 0)) {
    add('scorecard', 'You work to targets, and this one sets results beside them.');
  }
  if (special.clients.length > 1 || FREELANCE.test(words)) {
    add('freelance', 'You have worked for clients. Their names are at the top here.');
  }
  const role = roleOf(facts.headline, jobs[0]?.title ?? null);
  if (role === 'leadership' && years >= 6) {
    add('leader', 'You lead people. Posts and results come before the detail.');
  }
  if (role === 'design' && facts.contact.some((one) => one.kind === 'link')) {
    add('portfolio', 'You make things and have a link to show. Here it is hard to miss.');
  }
  if (role === 'tech') add('engineer', 'You are hired for your tools, so they are read first.');
  if (counted >= 3) {
    add('metrics', `${counted} of your lines have a number. The three strongest lead.`);
    if (jobs.length > 1) {
      add(
        'combination',
        'You have results from more than one job. They stand together at the top.',
      );
    }
  }
  if (jobs.length > 0) {
    add(
      'classic',
      jobs.length > 2
        ? `${plural(jobs.length, 'job')} in a row, newest first. The safest for online forms.`
        : 'The safest for online forms. Keep it ready beside any other.',
    );
  } else add('harvard', 'Study at the top, on a plain page that online forms can read.');
  return found.slice(0, 4);
}
