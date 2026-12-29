import { descriptionBlocks } from '@/lib/description-blocks';
import { postingSections, sentences, skillsOnOneLine } from '@/modules/matching';
import { askedSkills, isListed, skillsNamed, speaksOf } from '@/modules/resumes/review/skills';
import { finder, monthsWorked, type OwnPlace } from './lines';
import { ASK_MAX, MOST_ASKS, MOST_PROOFS, type Answer, type Ask } from './types';

/**
 * What a job asks for and what of the person's answers it, by fixed rules. They stand in when
 * there is no AI, and they check what the AI says. The posting is text from outside: it is cut
 * and searched, never obeyed.
 */

const NICE_PART =
  /nice[- ]to[- ]have|good[- ]to[- ]have|bonus|preferred|desirable|\bplus\b|extra points|even better/i;
const MUST_PART =
  /look(?:ing)? for|requir|qualif|must[- ]have|you(?:'|’)?(?:ll| will)? (?:have|bring|need|are)|who you are|about you|your (?:skills|experience|background)|^(?:key |core |technical )?skills|^experience|ideal|what it takes|eligib/i;
const DUTY_PART =
  /what you.{0,12}(?:do|own|work on)|responsib|the (?:role|job|work)\b|your (?:role|work)|day to day/i;
const OTHER_PART =
  /benefit|perk|what we offer|we offer|why (?:join|us|work)|about (?:us|the company|the team)|equal|diversity|how to apply|process|compensation|salary|pay\b|location|disclaimer/i;
const NICE_LINE =
  /nice[- ]to[- ]have|good[- ]to[- ]have|\b(?:is|are|as|would be|be) a (?:big |huge |strong |definite )?(?:plus|bonus|advantage)|\bpreferred\b|\bbonus\b|\ba plus\b|added advantage/i;
/** Not something a person can answer with their work, or what a page must never repeat. */
const NEVER =
  /₹|\bINR\b|\bCTC\b|\bLPA\b|\blakhs?\b|salary|compensation|equal opportunit|regardless of|https?:|www\.|@\w|insurance|\bperks?\b|paid leave|we offer|apply (?:now|here|by)|resume to/i;

/** Short, and still the posting's own words: cut only where a clause ends. */
export function shorten(line: string): string {
  let text = line
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.;,:]+$/, '');
  if (text.length > 96) {
    const ends = [...text.matchAll(/[,;(]| [-–] |\. /g)].map(({ index }) => index);
    const end = ends.filter((at) => at >= 24 && at <= 96).at(-1);
    if (end !== undefined) text = text.slice(0, end).trim();
    else if (text.length > ASK_MAX) text = text.slice(0, text.lastIndexOf(' ', ASK_MAX)).trim();
  }
  return text;
}

const NUMBER: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
  fifteen: 15,
};
/** The least years a phrase asks for: "5+ years", "3 to 5 years", "five or more years". */
export function yearsIn(text: string): number | null {
  const found =
    /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen)\b[^.\d]{0,3}(?:(?:to|-|–|or)\s*(?:\d{1,2}|more|\w+)\s*)?\+?\s*(?:years?|yrs?)\b/i.exec(
      text,
    )?.[1];
  if (!found) return null;
  const years = NUMBER[found.toLowerCase()] ?? Number(found);
  return years > 0 && years <= 25 ? years : null;
}

export interface Wanted {
  text: string;
  isMust: boolean;
}

export function asksOf(posting: string): Wanted[] {
  const must: string[] = [];
  const nice: string[] = [];
  const duties: string[] = [];
  const rest: string[] = [];
  for (const { title, text } of postingSections(posting)) {
    const into = !title
      ? rest
      : NICE_PART.test(title)
        ? nice
        : MUST_PART.test(title)
          ? must
          : OTHER_PART.test(title)
            ? null
            : DUTY_PART.test(title)
              ? duties
              : rest;
    if (!into) continue;
    for (const block of descriptionBlocks(text)) {
      const skills = block.kind === 'paragraph' ? skillsOnOneLine(block.text) : undefined;
      if (skills) must.push(...skills);
      else if (block.kind === 'list') into.push(...block.items);
      // Prose under no such heading is about the company more often than about the person.
      else if (into === must || into === nice) into.push(...sentences(block.text));
      else if (/^Experience: /.test(block.text)) must.push(block.text);
      else {
        rest.push(
          ...sentences(block.text).filter(
            (line) =>
              line.length <= 200 && (yearsIn(line) !== null || skillsNamed(line).length > 0),
          ),
        );
      }
    }
  }
  const seen = new Set<string>();
  const clean = (lines: string[], isMust: boolean) =>
    lines
      .filter((line) => !NEVER.test(line))
      .map((line) => ({ text: shorten(line), isMust: isMust && !NICE_LINE.test(line) }))
      .filter(({ text }) => {
        const key = text.toLowerCase();
        return text.length >= 2 && text.length <= ASK_MAX && !seen.has(key) && seen.add(key);
      });
  const wanted = [...clean(must, true), ...clean(rest, true)];
  // A posting that only says what the work is asks for people who have done such work.
  if (wanted.length < MOST_ASKS) wanted.push(...clean(duties, true));
  wanted.push(...clean(nice, false));
  const musts = wanted.filter(({ isMust }) => isMust);
  const others = wanted.filter(({ isMust }) => !isMust);
  const room = Math.min(others.length, Math.max(2, MOST_ASKS - musts.length));
  return [...musts.slice(0, MOST_ASKS - room), ...others.slice(0, room)];
}

const COMMON = new Set(
  'about across after also among another around based been being best between both build building business could deep demonstrated each ensure every excellent experience experienced familiarity from good great hands have help including into know knowledge like make making many more most must need other over people plus product products proven role should similar some someone solid strong such team teams than that their them then these they this those through track understanding using very well what when where which while will with within work worked working would year years your ability able comfort comfortable'.split(
    ' ',
  ),
);
const stem = (word: string) => word.replace(/(?:ing|ment|ers|ies|ied|ed|es|er|s|e)$/, '');
const stemsOf = (text: string) =>
  new Set(
    (text.toLowerCase().match(/\p{L}{4,}/gu) ?? [])
      .filter((word) => !COMMON.has(word))
      .map(stem)
      .filter((word) => word.length >= 3),
  );

export interface Paired {
  answer: Answer;
  proofs: string[];
}

/** The tools an ask names that are nowhere in the person's own words. */
export function toolsLacking(ask: string, places: readonly OwnPlace[]): string[] {
  const own = places.flatMap((place) => [place.title, ...place.lines.map(({ text }) => text)]);
  return skillsNamed(ask).filter(
    (skill) => !isListed(skill, own) && !own.some((text) => speaksOf(text, skill)),
  );
}

/** Whether the person has worked as long as an ask says. Null: it asks for no number of years. */
export function hasYears(ask: string, places: readonly OwnPlace[]): boolean | null {
  const years = yearsIn(ask);
  return years === null ? null : monthsWorked(places) >= years * 12;
}

export function pairByRule(ask: string, places: readonly OwnPlace[]): Paired {
  const jobs = places.filter(({ kind }) => kind === 'job');
  const about = stemsOf(ask.replace(/^Experience: /, ''));
  const years = hasYears(ask, places);
  if (years !== null) {
    // Which years count is a question of what the jobs were called: said only when it is plain.
    const same = jobs.filter(({ title }) => {
      const words = (title.toLowerCase().match(/\p{L}{4,}/gu) ?? []).map(stem);
      return words.some((word) => ask.toLowerCase().includes(word));
    });
    const isAny = about.size === 0 || /^Experience: /.test(ask);
    const enough = isAny ? years : hasYears(ask, same) === true;
    const shown = (same.length > 0 && !isAny ? same : jobs).filter(({ months }) => months);
    if (shown.length > 0) {
      return {
        answer: enough ? 'proven' : 'partly',
        proofs: shown.slice(0, MOST_PROOFS).map(({ id }) => id),
      };
    }
    return { answer: 'gap', proofs: [] };
  }
  const skillPlace = places.find(({ kind }) => kind === 'skills');
  const listed = skillPlace?.lines ?? [];
  const lines = places.filter(({ kind }) => kind !== 'skills').flatMap((place) => place.lines);
  const asked = askedSkills(
    ask,
    listed.map(({ text }) => text),
  );
  const isLacking = toolsLacking(ask, places).length > 0;
  const scored = lines
    .map((line) => {
      const skills = asked.filter((skill) => speaksOf(line.text, skill)).length;
      const own = stemsOf(line.text);
      return { id: line.id, skills, shared: [...about].filter((word) => own.has(word)).length };
    })
    .filter(({ skills, shared }) => skills > 0 || shared >= 2)
    .sort((a, b) => b.skills - a.skills || b.shared - a.shared);
  const best = scored[0];
  if (best) {
    // A shared word is near it; a named skill in a line of work is it.
    const isShown = best.skills > 0 && !isLacking;
    return { answer: isShown ? 'proven' : 'partly', proofs: [best.id] };
  }
  const named = listed.filter(({ text }) => asked.some((skill) => isListed(skill, [text])));
  if (named.length > 0) {
    return { answer: 'partly', proofs: named.slice(0, MOST_PROOFS).map(({ id }) => id) };
  }
  // "Degree in computer science"
  const study = places.find(
    ({ kind, title }) =>
      kind === 'study' &&
      /\b(?:degree|bachelor|master|b\.?tech|b\.?e\b|mba|graduate|diploma)/i.test(ask) &&
      title !== '',
  );
  if (study) {
    const said = stemsOf(study.title);
    const wants = [...about].filter((word) => !/degre|bachelor|master|graduat|diplom/.test(word));
    const isSame = wants.length === 0 || wants.some((word) => said.has(word));
    return { answer: isSame ? 'proven' : 'partly', proofs: [study.id] };
  }
  return { answer: 'gap', proofs: [] };
}

/** The page as the rules alone would make it. */
export function askedByRule(posting: string, places: readonly OwnPlace[]): Ask[] {
  const find = finder(places);
  return asksOf(posting).map(({ text, isMust }, index) => {
    const { answer, proofs } = pairByRule(text, places);
    return {
      id: `a${index + 1}`,
      text,
      isMust,
      answer,
      proofs: proofs.filter((id) => find(id)),
      note: '',
      isOff: false,
    };
  });
}
