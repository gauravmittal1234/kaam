import { isPlainAsk } from '@/modules/pitch/screen';
import type { PitchView } from '@/modules/pitch/types';
import { LENGTH, type FormQuestion, type StoredDoor, type TextDoor } from './types';

/**
 * The shapes, made by rule. Every sentence that says something about the candidate or the company is one that stands
 * in the checked pitch or in the confirmed profile; the rest is a greeting, the job's name and a
 * request to talk. Nothing here is written by an AI.
 */

/** One sentence of the pitch that may be used elsewhere, and what it speaks of. */
export interface Said {
  text: string;
  paragraph: number;
  /** 'me': the profile backs it. 'them': the job or the company's pages do. */
  about: 'me' | 'them' | 'plain';
}
export interface Basis {
  name: string;
  roleTitle: string;
  companyName: string;
  isDirect: boolean;
  toFirstName: string | null;
  said: Said[];
  project: { title: string; company: string; points: string[] } | null;
  noticePeriodDays: number | null;
  links: string[];
}

const GREETING = /^(hi|hello|dear|good (morning|afternoon|evening))\b[^.!?]{0,60}[,!]?$/i;
const SIGN_OFF =
  /^(kind |best |warm |many )?(regards|wishes|thanks|thank you|sincerely|yours \w+)\b[^.?]{0,60}[,.!]?$/i;

/** What of the email may be used: backed by a source, or holding nothing to back. */
export function saidIn(pitch: Pick<PitchView, 'documents' | 'claims'>, name: string) {
  const blocks = pitch.documents?.email.blocks ?? [];
  let leftOut = 0;
  const said: Said[] = [];
  blocks.forEach((units, paragraph) => {
    for (const { text: raw, state, claimNumbers } of units) {
      const text = raw.replace(/\s+/g, ' ').trim();
      if (!text || GREETING.test(text) || SIGN_OFF.test(text)) continue;
      if (text.replace(/[,.]$/, '').toLowerCase() === name.toLowerCase()) continue;
      if (state === 'flagged' || state === 'not_checked') {
        leftOut += 1;
        continue;
      }
      const kinds = pitch.claims
        .filter((claim) => claimNumbers.includes(claim.number))
        .map((claim) => claim.sourceKind);
      said.push({
        text,
        paragraph,
        about: kinds.includes('profile') ? 'me' : kinds.length > 0 ? 'them' : 'plain',
      });
    }
  });
  return { said, leftOut };
}

/** A figure is what they remember, so with room for little it goes first. */
const figuresFirst = (said: Said[]) =>
  [...said].sort((a, b) => Number(/\d/.test(b.text)) - Number(/\d/.test(a.text)));

const isAbout = (basis: Basis) =>
  basis.isDirect
    ? `I would like to work with ${basis.companyName} as ${article(basis.roleTitle)}.`
    : `I am applying for the ${roleOf(basis)} role at ${basis.companyName}.`;
const roleOf = (basis: Basis) => basis.roleTitle.replace(/\s+role$/i, '');
const article = (title: string) => `${/^[aeiou]/i.test(title) ? 'an' : 'a'} ${title}`;
const greeting = (basis: Basis, word = 'Hi') =>
  basis.toFirstName ? `${word} ${basis.toFirstName},` : `${word},`;

/** Takes sentences, best first, while they fit; gives them back in the order of the pitch. */
function fit(said: Said[], room: number, most: number): Said[] {
  const taken: Said[] = [];
  let left = room;
  for (const each of said) {
    if (taken.length === most) break;
    if (each.text.length + 1 > left) continue;
    taken.push(each);
    left -= each.text.length + 1;
  }
  return [...said].filter((each) => taken.includes(each));
}
const inOrder = (basis: Basis, picked: Said[]) =>
  basis.said.filter((each) => picked.includes(each));
const facts = (basis: Basis, about: Said['about']) =>
  basis.said.filter((each) => each.about === about);
const join = (said: Said[]) => said.map(({ text }) => text).join(' ');

/** Opening, then what fits of their strongest facts, then the ask. Never over the limit. */
function short(basis: Basis, door: 'note' | 'message' | 'whatsapp'): string {
  const { limit, good } = LENGTH[door];
  const max = Math.min(limit, good);
  const isNote = door === 'note';
  const open = isNote
    ? greeting(basis)
    : door === 'whatsapp'
      ? `${greeting(basis)} this is ${basis.name}.`
      : greeting(basis);
  const about = isAbout(basis);
  const ask = isNote
    ? 'Could we connect?'
    : door === 'whatsapp'
      ? 'May I send you my resume here?'
      : 'Could we speak for 15 minutes this week?';
  const gaps = isNote ? 3 : 8;
  const base = open.length + ask.length + gaps + (door === 'message' ? basis.name.length + 2 : 0);
  // A long job title can leave no room in a note: then the facts matter less than the job.
  const room = max - base - about.length;
  const mine = figuresFirst(facts(basis, 'me'));
  const picked =
    door === 'message'
      ? inOrder(basis, [...fit(mine, room * 0.7, 3), ...fit(facts(basis, 'them'), room * 0.3, 1)])
      : inOrder(basis, fit(mine, room, door === 'note' ? 1 : 2));
  if (isNote) {
    const text = [open, about, join(picked), ask].filter(Boolean).join(' ');
    return text.length <= limit ? text : `${open} ${ask}`;
  }
  return [
    open,
    [about, join(picked)].filter(Boolean).join(' '),
    door === 'message' ? `${ask}\n\n${basis.name}` : ask,
  ].join('\n\n');
}

function letter(basis: Basis): string {
  const paragraphs = new Map<number, string[]>();
  // A question that asks for a talk is said once, at the end, in the letter's own way.
  for (const { text, paragraph } of basis.said.filter((each) => !isPlainAsk(each.text))) {
    paragraphs.set(paragraph, [...(paragraphs.get(paragraph) ?? []), text]);
  }
  return [
    basis.toFirstName ? `Dear ${basis.toFirstName},` : `Dear ${basis.companyName} team,`,
    isAbout(basis),
    ...[...paragraphs.values()].map((sentences) => sentences.join(' ')),
    'I would be glad to talk it through with you. Thank you for reading.',
    `Kind regards,\n${basis.name}`,
  ].join('\n\n');
}

function answer(basis: Basis, question: FormQuestion): string {
  switch (question) {
    case 'why_us':
      return join(facts(basis, 'them'));
    case 'why_you':
      return join(facts(basis, 'me'));
    case 'project': {
      const { project } = basis;
      if (!project || project.points.length === 0) return '';
      const points = project.points.map((point) => (/[.!?]$/.test(point) ? point : `${point}.`));
      return `At ${project.company}, as ${project.title}:\n${points.map((point) => `- ${point}`).join('\n')}`;
    }
    case 'notice': {
      const days = basis.noticePeriodDays;
      if (days === null) return '';
      return days === 0 ? 'I can start right away.' : `${days} days.`;
    }
    case 'pay':
      return '';
    case 'links':
      return basis.links.join('\n');
  }
}

export function makeDoor(basis: Basis, door: StoredDoor): string {
  if (door.startsWith('form:')) return answer(basis, door.slice(5) as FormQuestion);
  return door === 'letter' ? letter(basis) : short(basis, door as Exclude<TextDoor, 'letter'>);
}
