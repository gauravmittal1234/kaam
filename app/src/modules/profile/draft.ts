import { LIMITS, type AiResume, type ResumeDraft } from './types';

const TOP_LINES = 5;

/**
 * Turn the AI's reading of a resume into the draft a candidate checks.
 *
 * The AI's output is untrusted: every string is trimmed and cut to length, blank items
 * are dropped, impossible dates become "not known", and each quote is kept only if it
 * really appears in the resume text. An item whose quote is wrong, but which a line of the
 * resume says word for word, is given that line.
 */

/** Fold away differences that do not matter when looking for a quote. */
export function foldForMatch(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[\u2018-\u201B\u2032\u2039\u203A`\u00B4]/g, "'")
    .replace(/[\u201C-\u201F\u2033\u00AB\u00BB]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** A full stop or the like at the end says nothing about whether the words are the resume's. */
const withoutEnd = (folded: string) => folded.replace(/[\s.,;:!?]+$/, '');

/** Whether these words stand in the text whole: not inside a longer word, and "2" not in "2.5". */
function hasWords(text: string, wanted: string): boolean {
  if (!wanted) return false;
  for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1)) {
    const isInside =
      /[\p{L}\p{N}+#]$|\d[.,]$/u.test(text.slice(Math.max(0, at - 2), at)) ||
      /^(?:[\p{L}\p{N}+#%]|[.,]\d)/u.test(text.slice(at + wanted.length, at + wanted.length + 2));
    if (!isInside) return true;
  }
  return false;
}

const clean = (value: string | null | undefined, max: number): string | null => {
  const trimmed = (value ?? '').replace(/\s+/g, ' ').trim();
  return trimmed ? trimmed.slice(0, max) : null;
};

const cleanBlock = (value: string | null | undefined, max: number): string | null => {
  const trimmed = (value ?? '').trim();
  return trimmed ? trimmed.slice(0, max) : null;
};

const wholeNumberIn = (value: number | null, min: number, max: number): number | null =>
  value !== null && Number.isInteger(value) && value >= min && value <= max ? value : null;

const year = (value: number | null) => wholeNumberIn(value, 1950, 2100);
const month = (value: number | null) => wholeNumberIn(value, 1, 12);

export function toResumeDraft(ai: AiResume, resumeText: string): ResumeDraft | null {
  if (!ai.readable) return null;
  const haystack = foldForMatch(resumeText);
  const quote = (value: string): string | null => {
    const candidate = cleanBlock(value, LIMITS.quote);
    if (!candidate) return null;
    const folded = foldForMatch(candidate);
    if (folded.length < 3) return null;
    const words = withoutEnd(folded);
    // Without its full stop "Raised 2." must still not be found in "Raised 2.5 crore".
    const isThere = words === folded ? haystack.includes(folded) : hasWords(haystack, words);
    return isThere ? candidate : null;
  };
  const lines = resumeText.split('\n').map((line) => ({ line, folded: foldForMatch(line) }));
  /** The resume's own line that says exactly this, as whole words. Then it is not in doubt. */
  const lineSaying = (value: string | null, among = lines): string | null => {
    const wanted = withoutEnd(foldForMatch(value ?? ''));
    return cleanBlock(among.find(({ folded }) => hasWords(folded, wanted))?.line, LIMITS.quote);
  };
  // A fact about the person counts only where a resume says it: at the top. The city of an old
  // job further down is not where they live.
  const top = lines.filter(({ folded }) => folded !== '').slice(0, TOP_LINES);
  const field = (
    input: { value: string; source: string } | null,
    max: number,
    block = false,
  ): { value: string; source: string | null } | null => {
    const value = block ? cleanBlock(input?.value, max) : clean(input?.value, max);
    return value && input ? { value, source: quote(input.source) ?? lineSaying(value, top) } : null;
  };

  const experience: ResumeDraft['experience'] = [];
  for (const entry of ai.experience) {
    if (experience.length >= LIMITS.experience) break;
    const company = clean(entry.company, 200);
    const title = clean(entry.title, 200);
    if (!company || !title) continue;
    const key = `exp-${experience.length}`;
    const highlights: ResumeDraft['experience'][number]['highlights'] = [];
    for (const highlight of entry.highlights) {
      if (highlights.length >= LIMITS.highlightsPerEntry) break;
      const text = clean(highlight.text, 600);
      if (!text) continue;
      highlights.push({
        key: `${key}-${highlights.length}`,
        text,
        source: quote(highlight.source) ?? lineSaying(text),
      });
    }
    const startYear = year(entry.startYear);
    const endYear = entry.isCurrent ? null : year(entry.endYear);
    experience.push({
      key,
      company,
      title,
      location: clean(entry.location, 120),
      startYear,
      startMonth: startYear === null ? null : month(entry.startMonth),
      endYear,
      endMonth: endYear === null ? null : month(entry.endMonth),
      isCurrent: entry.isCurrent,
      source: quote(entry.source),
      highlights,
    });
  }

  const education: ResumeDraft['education'] = [];
  for (const entry of ai.education) {
    if (education.length >= LIMITS.education) break;
    const institution = clean(entry.institution, 200);
    if (!institution) continue;
    education.push({
      key: `edu-${education.length}`,
      institution,
      degree: clean(entry.degree, 200),
      fieldOfStudy: clean(entry.fieldOfStudy, 200),
      startYear: year(entry.startYear),
      endYear: year(entry.endYear),
      source: quote(entry.source),
    });
  }

  const skills: ResumeDraft['skills'] = [];
  const seen = new Set<string>();
  for (const skill of ai.skills) {
    if (skills.length >= LIMITS.skills) break;
    const name = clean(skill.name, 80);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    skills.push({
      key: `skill-${skills.length}`,
      name,
      source: quote(skill.source) ?? lineSaying(name),
    });
  }

  const draft: ResumeDraft = {
    fullName: field(ai.fullName, 120),
    headline: field(ai.headline, 200),
    location: field(ai.location, 120),
    summary: field(ai.summary, 2000, true),
    experience,
    education,
    skills,
  };
  const empty =
    !draft.fullName && experience.length === 0 && education.length === 0 && skills.length === 0;
  return empty ? null : draft;
}
