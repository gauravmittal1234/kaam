import { contactItems } from '@/modules/resumes/build';
import { publicSettings } from '@/modules/resumes/public-copy';
import type { ResumeSettings, ResumeSource } from '@/modules/resumes/types';
import { finder, ownPlaces } from './lines';
import type { Answer, Draft, FitPage } from './types';

/**
 * The page, out of the draft and the person's own profile. Pure and used by the preview and by
 * Publish alike, so that the two cannot differ. Nothing gets on the page but what is named here.
 */
export function buildPage(
  source: ResumeSource,
  settings: ResumeSettings,
  draft: Draft,
  job: { roleTitle: string; companyName: string },
  now = new Date(),
): FitPage {
  const places = ownPlaces(source, settings, now);
  const find = finder(places);
  const open = publicSettings(settings, draft.contact, source.location);
  const asks = draft.asks
    .filter((ask) => ask.isMust || !ask.isOff)
    .map((ask) => {
      const found = ask.proofs.flatMap((id) => find(id) ?? []);
      const answer = answerOf(ask.answer, found, ask.note);
      return {
        text: ask.text,
        isMust: ask.isMust,
        answer,
        proofs:
          answer === 'gap'
            ? []
            : found.map(({ text, where, at, line }) => ({ text, where, place: at, line })),
        note: ask.note,
      };
    });
  return {
    name: source.fullName.replace(/\s+/g, ' ').trim(),
    headline: source.headline?.replace(/\s+/g, ' ').trim() || null,
    ...job,
    contact: contactItems(open.contact, null),
    asks: [...asks.filter((ask) => ask.isMust), ...asks.filter((ask) => !ask.isMust)],
    isShort: draft.asks.some((ask) => !ask.isMust && ask.isOff),
    places: places.map(({ kind, title, org, dates, link, lines }) => ({
      kind,
      title,
      org,
      dates,
      link,
      lines: lines.map(({ text }) => text),
    })),
  };
}

/**
 * What an answer may call itself. "Shown" needs a line that shows it: a name in a list of skills
 * is only part of the way, and with nothing behind it at all it is a gap, whatever was chosen.
 */
export function answerOf(
  chosen: Answer,
  found: { place: { kind: string } }[],
  note: string,
): Answer {
  if (chosen === 'gap') return 'gap';
  if (found.length === 0) return chosen === 'partly' && note.trim() ? 'partly' : 'gap';
  if (chosen === 'proven' && found.every(({ place }) => place.kind === 'skills')) return 'partly';
  return chosen;
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/** The count in one honest sentence. Never a percentage, and gaps are not left to be found out. */
export function countLine(page: Pick<FitPage, 'asks' | 'isShort' | 'companyName'>): string {
  const all = page.asks.length;
  const of = (answer: Answer) => page.asks.filter((ask) => ask.answer === answer).length;
  const [shown, part, gap] = [of('proven'), of('partly'), of('gap')];
  const things = `${all} ${plural(all, 'thing', 'things')} ${page.isShort ? 'answered on this page' : 'you ask for'}`;
  if (shown === all) return `All ${things}, with proof.`.replace(/^All 1 thing /, 'The one thing ');
  const rest = [part > 0 ? `${part} in part` : '', gap > 0 ? `${gap} not yet` : '']
    .filter(Boolean)
    .join(', ');
  if (gap === all) return `None of the ${things} yet.`;
  if (shown === 0) return `Of the ${things}: ${rest}.`;
  return `${shown} of the ${things}, with proof. ${rest[0]!.toUpperCase()}${rest.slice(1)}.`;
}

/** The two proofs to be remembered by: the first the job must have, and two different ones. */
export function strongest(page: FitPage): { text: string; where: string | null; ask: number }[] {
  const seen = new Set<string>();
  const all = page.asks.flatMap((ask, index) =>
    ask.answer === 'gap'
      ? []
      : ask.proofs
          .filter(({ line, place }) => {
            const kind = page.places[place]?.kind;
            return kind === 'study' || (line !== null && kind !== 'skills');
          })
          .map((proof) => ({
            text: proof.text,
            where: proof.where,
            ask: index,
            rank:
              (ask.answer === 'proven' ? 0 : 4) +
              (ask.isMust ? 0 : 2) +
              (/\d/.test(proof.text) ? 0 : 1) +
              // A degree is shown only where the work has nothing more to show.
              (proof.line === null ? 8 : 0),
          })),
  );
  const best = all
    .sort((a, b) => a.rank - b.rank || a.ask - b.ask)
    .filter(({ text }) => !seen.has(text) && seen.add(text));
  // Two different things are shown, where there are two.
  const second = best.find(({ ask }) => ask !== best[0]?.ask) ?? best[1];
  return [...best.slice(0, 1), ...(second ? [second] : [])].map(({ text, where, ask }) => ({
    text,
    where,
    ask,
  }));
}

/**
 * For a page where nothing is answered yet: what the person has done, said as that and no more.
 * The lines with a figure in them, from the latest work first.
 */
export function workSoFar(page: FitPage): { text: string; where: string | null }[] {
  return page.places
    .filter(({ kind }) => kind === 'job' || kind === 'project')
    .flatMap(({ title, org, dates, lines }) =>
      lines
        .filter((text) => /\d/.test(text))
        .map((text) => ({ text, where: [title, org, dates].filter(Boolean).join(', ') || null })),
    )
    .slice(0, 2);
}

/** The asks each place and each line answers, by their number on the page. */
export function answeredBy(page: FitPage) {
  const places = page.places.map(() => new Set<number>());
  const lines = page.places.map((place) => place.lines.map(() => [] as number[]));
  page.asks.forEach((ask, index) => {
    for (const { place, line } of ask.proofs) {
      places[place]?.add(index);
      if (line !== null) lines[place]?.[line]?.push(index);
    }
  });
  return { places: places.map((set) => [...set]), lines };
}
