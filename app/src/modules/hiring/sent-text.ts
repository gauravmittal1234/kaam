import { parseStudy, sectionOf, studyUnits, textOf } from '@/modules/study/read';

/**
 * Reading what a candidate sent, for the hiring screens. Everything here works on the text of
 * one application and nothing else, and only ever repeats it: it writes no words of its own
 * about a person. Safe to import from client components.
 */

export type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: string[] };

const BULLET = /^\s*[•*-]\s+/;
const RESUME_HEADINGS = /^(summary|experience|education|skills|projects|certifications)$/i;
const HEADING_LIMIT = 90;

/** A line of its own that ends like a title does, not like a sentence or a greeting. */
const looksLikeHeading = (line: string) =>
  line.length <= HEADING_LIMIT && /^[\p{Lu}\p{N}]/u.test(line) && !/[.,:;!…]$/.test(line);

/**
 * Plain text as headings, paragraphs and lists, keeping every word. `letter` never has
 * headings: a name under an email is a signature.
 */
export function blocksOf(text: string, kind: 'letter' | 'report' | 'resume'): Block[] {
  const blocks: Block[] = [];
  const parts = text.replace(/\r\n?/g, '\n').split(/\n{2,}/);
  parts.forEach((part, partIndex) => {
    const lines = part.split('\n').filter((line) => line.trim() !== '');
    const isLast = partIndex === parts.length - 1;
    let plain: string[] = [];
    const flush = () => {
      if (plain.length > 0) blocks.push({ kind: 'paragraph', text: plain.join('\n') });
      plain = [];
    };
    lines.forEach((line) => {
      if (BULLET.test(line)) {
        flush();
        const item = line.replace(BULLET, '');
        const last = blocks.at(-1);
        if (last?.kind === 'list') last.items.push(item);
        else blocks.push({ kind: 'list', items: [item] });
        return;
      }
      const isHeading =
        kind === 'resume'
          ? RESUME_HEADINGS.test(line.trim())
          : kind === 'report' && lines.length === 1 && !isLast && looksLikeHeading(line.trim());
      if (isHeading) {
        flush();
        blocks.push({ kind: 'heading', text: line.trim() });
      } else plain.push(line);
    });
    flush();
  });
  return blocks;
}

/**
 * What the candidate says they do: the line under their name at the top of the resume they
 * sent. Null when the resume does not begin that way.
 */
export function headlineOf(resume: string, candidateName: string): string | null {
  const [first, second] = resume.split('\n').map((line) => line.trim());
  if (!first || !second || first.toLowerCase() !== candidateName.trim().toLowerCase()) return null;
  return second.length > 200 || RESUME_HEADINGS.test(second) ? null : second;
}

/**
 * Their idea for the team in one line: the title of the case study they sent, or the subject
 * of their email when that has none.
 */
export function ideaOf(sent: { caseStudyTitle: string | null; emailSubject: string }): string {
  return sent.caseStudyTitle?.trim() || sent.emailSubject.trim();
}

/** The sentence their case study opens with, word for word. Null when it has no words. */
export function openingOf(caseStudyBody: string): string | null {
  const study = parseStudy(caseStudyBody);
  const short = study && sectionOf(study, 'summary');
  const problem = short && textOf(short.lines, 'problem');
  if (problem) return problem;
  if (study) return studyUnits(study).find((unit) => !unit.isName)?.text ?? null;
  const first = blocksOf(caseStudyBody, 'report').find((block) => block.kind !== 'heading');
  if (!first) return null;
  return (first.kind === 'list' ? first.items[0] : sentencesOf(first.text)[0]) ?? null;
}

export interface Backed {
  /** A sentence from the pitch email or the case study. */
  claim: string;
  /** The line of the same person's resume that says it too. */
  evidence: string;
  /** The job that line is under, as the resume writes it. Null for the summary. */
  where: string | null;
}

const STOP = new Set(
  'a an and are as at be been by for from has have i in into is it its me my now of on or our that the their them this to was we were with would you your'.split(
    ' ',
  ),
);
const words = (text: string) =>
  new Set(
    text
      .toLowerCase()
      .match(/[\p{L}\p{N}%]+/gu)
      ?.filter((word) => !STOP.has(word)) ?? [],
  );
/** How much of a resume line a sentence has to repeat to count as saying the same thing. */
const SAME = 0.6;
const SHORTEST_LINE = 4;

/**
 * Sentences the candidate wrote about themselves that a line of their own resume backs, best
 * first. Both sides are quoted, so a reader can judge; nothing is scored or summed up.
 */
export function backedClaims(
  sent: { emailBody: string; caseStudyBody: string; resumeBody: string },
  limit = 4,
): Backed[] {
  const lines: { text: string; where: string | null; words: Set<string> }[] = [];
  let section = '';
  let where: string | null = null;
  for (const raw of sent.resumeBody.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (RESUME_HEADINGS.test(line)) {
      section = line.toLowerCase();
      where = null;
    } else if (BULLET.test(raw)) {
      const text = line.replace(BULLET, '');
      lines.push({ text, where, words: words(text) });
    } else if (section === 'summary') {
      for (const text of sentencesOf(line)) lines.push({ text, where: null, words: words(text) });
    } else if (section === 'experience') {
      where = line.replace(/\s+—\s+/g, ', ');
    }
  }
  const usable = lines.filter((line) => line.words.size >= SHORTEST_LINE);
  const best = new Map<string, Backed & { score: number }>();
  for (const claim of [...sentencesOf(sent.emailBody), ...studySentences(sent.caseStudyBody)]) {
    if (!/\b(I|my|me)\b/.test(claim)) continue;
    const said = words(claim);
    for (const line of usable) {
      const shared = [...line.words].filter((word) => said.has(word)).length;
      const score = shared / line.words.size;
      // A figure the line does not have makes it another claim, however alike the words are.
      if ([...said].some((word) => /\d/.test(word) && !line.words.has(word))) continue;
      if (score >= SAME && score > (best.get(line.text)?.score ?? 0)) {
        best.set(line.text, { claim, evidence: line.text, where: line.where, score });
      }
    }
  }
  const claims = new Set<string>();
  return [...best.values()]
    .sort((a, b) => b.score - a.score)
    .filter(({ claim }) => !claims.has(claim) && claims.add(claim))
    .slice(0, limit)
    .map(({ claim, evidence, where: place }) => ({ claim, evidence, where: place }));
}

/** What the case study says, without the names of its lines. */
const studySentences = (body: string): string[] => {
  const study = parseStudy(body);
  return study ? studyUnits(study).map((unit) => unit.text) : sentencesOf(body);
};

const AMOUNT =
  /(?:₹\s?)?\d[\d,]*(?:\.\d+)?(?:\s?%|\s?(?:percentage points|points|lakh|crore|million|billion|times)\b|x\b)|₹\s?\d[\d,]*(?:\.\d+)?|\b\d{1,3}(?:,\d{2,3})+\b/;
const FROM_TO = new RegExp(`(?:from\\s+)?(${AMOUNT.source})\\s+to\\s+(${AMOUNT.source})`);

/**
 * One figure to show large: the first in their sentences that their resume backs, cut out as
 * they wrote it, with the sentence it comes from. Null when none of them has a figure.
 */
export function figureOf(claims: Backed[]): { figure: string; claim: string } | null {
  for (const { claim } of claims) {
    const change = FROM_TO.exec(claim);
    if (change) return { figure: `${change[1]} to ${change[2]}`, claim };
    const amount = AMOUNT.exec(claim);
    if (amount) return { figure: amount[0], claim };
  }
  return null;
}

const sentencesOf = (text: string) =>
  text
    .split(/\n+|(?<=[.!?])\s+(?=[\p{Lu}\p{N}])/u)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
