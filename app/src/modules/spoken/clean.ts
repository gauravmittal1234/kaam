import { wordsOf } from '@/lib/words';
import { hasUnsaidNumber, numbersIn } from './numbers';
import { QUESTION_IDS, type QuestionId } from './questions';
import {
  MOST,
  spokenDraftSchema,
  type AiSpoken,
  type Said,
  type SpokenDraft,
  type SpokenLine,
} from './types';

/**
 * From what the AI made of the answers to the draft a person decides on. The AI's output is
 * untrusted: nothing stays that cannot be shown beside the words it came from, no number stays
 * that was not said, and no company that was not named.
 */

export type Answers = Partial<Record<QuestionId, string>>;

/** The AI copies the words, and slips now and then. This much of them must be there, in one place. */
const LEAST_SHARED = 0.8;

const tidy = (value: string | null, max: number): string | null =>
  (value ?? '')
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*\u2014\s*/g, ', ')
    .trim()
    .slice(0, max)
    .trim() || null;

interface Word {
  text: string;
  from: number;
  to: number;
}
const placed = (text: string): Word[] =>
  [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map((match) => ({
    text: match[0].normalize('NFKC').toLowerCase(),
    from: match.index,
    to: match.index + match[0].length,
  }));

/** Where in the answers these words were said. What comes back is copied from the answer itself. */
export function findSaid(source: string, answers: Answers): Said | null {
  const wanted = wordsOf(source);
  if (wanted.length === 0) return null;
  let best: { question: QuestionId; from: number; to: number; score: number } | null = null;
  for (const question of QUESTION_IDS) {
    const words = placed(answers[question] ?? '');
    const size = Math.min(wanted.length, words.length);
    for (let start = 0; size > 0 && start + size <= words.length; start += 1) {
      const left = new Map<string, number>();
      for (const word of wanted) left.set(word, (left.get(word) ?? 0) + 1);
      let shared = 0;
      for (const word of words.slice(start, start + size)) {
        const count = left.get(word.text) ?? 0;
        if (count === 0) continue;
        left.set(word.text, count - 1);
        shared += 1;
      }
      const share = shared / wanted.length;
      if (share < LEAST_SHARED) continue;
      // Between two places with the same words, the one where they stand in the same order.
      const inPlace = wanted.filter((word, at) => words[start + at]?.text === word).length;
      const score = share + inPlace / wanted.length / 10;
      if (score <= (best?.score ?? 0)) continue;
      best = {
        question,
        from: (words[start] as Word).from,
        to: (words[start + size - 1] as Word).to,
        score,
      };
    }
  }
  if (!best) return null;
  const answer = answers[best.question] as string;
  // The sign after the last word belongs to it: "20%".
  const to = answer[best.to] === '%' ? best.to + 1 : best.to;
  const quote = answer.slice(best.from, to).replace(/\s+/g, ' ').slice(0, MOST.quote).trim();
  return { question: best.question, quote };
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const MONTHS: RegExp[] = [
  /\bjan/i,
  /\bfeb/i,
  /\bmar(?:ch)?\b/i,
  /\bapr/i,
  /\bmay\b|\bmai\b/i,
  /\bjun/i,
  /\bjul/i,
  /\baug/i,
  /\bsep/i,
  /\boct/i,
  /\bnov/i,
  /\bdec/i,
];

export function cleanDraft(ai: AiSpoken, answers: Answers): SpokenDraft | null {
  const everything = QUESTION_IDS.map((id) => answers[id] ?? '').join('\n');
  const allWords = new Set(wordsOf(everything));
  const allNumbers = numbersIn(everything);

  const year = (value: number | null) =>
    value !== null &&
    Number.isInteger(value) &&
    value >= 1950 &&
    value <= 2100 &&
    allNumbers.has(String(value))
      ? value
      : null;
  const month = (value: number | null, ofYear: number | null) =>
    ofYear !== null && value !== null && MONTHS[value - 1]?.test(everything) ? value : null;
  /** A name has to have been said. Written another way ("tcs", "T.C.S.") it still shares a word. */
  const named = (value: string | null, max: number) => {
    const name = tidy(value, max);
    if (!name) return null;
    const words = wordsOf(name);
    const joined = words.join('');
    return words.some((word) => word.length > 1 && allWords.has(word)) || allWords.has(joined)
      ? name
      : null;
  };
  const field = (value: { value: string; source: string } | null, max: number) => {
    const words = tidy(value?.value ?? null, max);
    const said = value && findSaid(value.source, answers);
    if (!words || !said || hasUnsaidNumber(words, answers[said.question] ?? '')) return null;
    return { text: words, said };
  };

  const taken = new Set<string>();
  const lines = (list: { text: string; source: string }[], max: number): SpokenLine[] => {
    const kept: SpokenLine[] = [];
    for (const item of list) {
      if (kept.length >= max) break;
      const written = tidy(item.text, 600);
      const said = findSaid(item.source, answers);
      if (!written || !said) continue;
      const isOwnWords = hasUnsaidNumber(written, answers[said.question] ?? '');
      const text = isOwnWords ? capital(said.quote) : capital(written);
      const folded = wordsOf(text).join(' ');
      if (!folded || taken.has(folded)) continue;
      taken.add(folded);
      kept.push({ text, said, isOwnWords });
    }
    return kept;
  };

  const loose = [...ai.loose];
  const jobs: SpokenDraft['jobs'] = [];
  for (const job of ai.jobs) {
    const company = named(job.company, 200);
    const title = tidy(job.title, 200);
    const said =
      findSaid(job.source, answers) ??
      (company ? findSaid(company, answers) : null) ??
      (title ? findSaid(title, answers) : null);
    // Without a name for it there is no job to show, and its lines still count.
    if ((!company && !title) || !said || jobs.length >= MOST.jobs) {
      loose.push(...job.lines);
      continue;
    }
    const startYear = year(job.startYear);
    const endYear = job.isCurrent ? null : year(job.endYear);
    const isTurned = startYear !== null && endYear !== null && endYear < startYear;
    jobs.push({
      company,
      title: title && !hasUnsaidNumber(title, everything) ? title : null,
      location: named(job.location, 120),
      startYear,
      startMonth: month(job.startMonth, startYear),
      endYear: isTurned ? null : endYear,
      endMonth: isTurned ? null : month(job.endMonth, endYear),
      isCurrent: job.isCurrent,
      said,
      lines: lines(job.lines, MOST.lines),
    });
  }

  const studies: SpokenDraft['studies'] = [];
  for (const study of ai.studies) {
    const institution = named(study.institution, 200);
    const degree = tidy(study.degree, 200);
    const said = findSaid(study.source, answers);
    if ((!institution && !degree) || !said || studies.length >= MOST.studies) continue;
    studies.push({
      institution,
      degree,
      fieldOfStudy: tidy(study.fieldOfStudy, 200),
      startYear: year(study.startYear),
      endYear: year(study.endYear),
      said,
    });
  }

  const skills: SpokenDraft['skills'] = [];
  const seen = new Set<string>();
  for (const skill of ai.skills) {
    const name = tidy(skill.name, 80);
    const said = findSaid(skill.source, answers);
    if (!name || !said || seen.has(name.toLowerCase()) || skills.length >= MOST.skills) continue;
    seen.add(name.toLowerCase());
    skills.push({ name, said });
  }

  const draft: SpokenDraft = {
    headline: field(ai.headline, 200),
    location: ai.location && named(ai.location.value, 120) ? field(ai.location, 120) : null,
    next: field(ai.next, 400),
    jobs,
    loose: lines(loose, MOST.loose),
    studies,
    skills,
  };
  const isEmpty =
    !draft.headline &&
    !draft.next &&
    jobs.length + draft.loose.length + studies.length + skills.length === 0;
  return isEmpty ? null : spokenDraftSchema.parse(draft);
}
