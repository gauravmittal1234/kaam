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

/** A heading that announces what they would do, not what they saw or did before. */
const PLAN_HEADING = /\b(would|will|plan|propose|first \d+)\b/i;

export interface Plan {
  /** The candidate's own heading over these lines, if they gave one. */
  heading: string | null;
  lines: string[];
}

/** The first lines of what they would do, word for word. The opening lines if no part says so. */
export function planOf(caseStudyBody: string, limit = 3): Plan {
  const blocks = blocksOf(caseStudyBody, 'report');
  const planAt = blocks.findIndex(
    (block) => block.kind === 'heading' && PLAN_HEADING.test(block.text),
  );
  const from = planAt >= 0 ? planAt : blocks.findIndex((block) => block.kind !== 'heading') - 1;
  const heading = blocks[from];
  const lines: string[] = [];
  for (const block of blocks.slice(from + 1)) {
    if (block.kind === 'heading') break;
    lines.push(...(block.kind === 'list' ? block.items : sentencesOf(block.text)));
  }
  return {
    heading: heading?.kind === 'heading' ? heading.text : null,
    lines: lines.slice(0, limit),
  };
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
  for (const claim of [...sentencesOf(sent.emailBody), ...sentencesOf(sent.caseStudyBody)]) {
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

const sentencesOf = (text: string) =>
  text
    .split(/\n+|(?<=[.!?])\s+(?=[\p{Lu}\p{N}])/u)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
