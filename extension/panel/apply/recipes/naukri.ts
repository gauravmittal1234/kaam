/**
 * Naukri. NOT SEEN: Naukri does not open for us without a browser it knows, and applying needs an
 * account. Everything marked "assumed" comes from public scripts of others that work on its page
 * (github.com/lordzohar/Naukri-autoapply-bot, read 30 December 2026) and from its public help.
 * It must be tried by hand, by a person, for a job they want, before anybody relies on it.
 *
 * Assumed:
 *  - A signed-in person sees one button, "Apply". It may send at once, so "submitting" is
 *    reported before it, not after the questions.
 *  - Questions then come one at a time in a chat on the right, with "Save" under each.
 *  - While the chat waits for an answer the application is not sent.
 *  - "Apply on company site" leaves Naukri, in the same tab or a new one.
 *  - The resume is the one in their Naukri profile. No file is asked for. See `resume-part.ts`.
 *  - The words of its confirmation, and "Applied" on a job applied to before.
 *
 * Whatever is not as expected stops with `changed_page`, or "could not confirm" after the press.
 */
import { all, isSeen, textOf, until, wait } from '../dom';
import { normal, planFor, toAsk } from '../match';
import type { Heard, Recipe, Talk } from '../recipe';

const seen = (where: string, root?: ParentNode) => all(where, root).filter(isSeen);
/** Assumed: the ids of the buttons beside the title. Their words must agree. */
const buttons = () =>
  seen('button,a[role=button]').filter((it) => !it.closest('[class*=similar],aside,footer'));
const named = (words: RegExp) => buttons().filter((it) => words.test(normal(textOf(it))));

/** Assumed. Only in a place that speaks of this application, never in the job's own text. */
const DONE =
  /(you have |youve )?successfully applied|applied successfully|application (has been )?(sent|submitted) successfully/;
const PLACES =
  '[class*=apply-message],[class*=apply-status],[class*=applied],[role=alert],[role=status],[role=dialog],h1,h2';

const ELSEWHERE = /^apply on company (web)?site$/;

const chat = () => seen('.chatbot_Drawer,[id*=ChatbotContainer]')[0] ?? null;
const lastQuestion = (box: HTMLElement) =>
  textOf(all('.chatbot_ListItem.botItem .msg,.chatbot_ListItem .botMsg .msg', box).at(-1));
const asked = (box: HTMLElement) =>
  all('.chatbot_ListItem.botItem .msg,.chatbot_ListItem .botMsg .msg', box).length;

/** The question that was answered last, so that it is never answered twice. */
let answered = '';

async function save(box: HTMLElement, before: number): Promise<boolean> {
  const button = await until(
    () => seen('.sendMsg', box).find((it) => !it.closest('[class*=disabled]')),
    3000,
  );
  if (!button) return false;
  button.click();
  return (await until(() => !chat() || asked(box) > before, 10_000)) !== null;
}

/** One question of the chat. Anything else in it is not known here, and nothing is written. */
async function answerNext(box: HTMLElement, { answers, fields }: Talk): Promise<Heard> {
  const label = lastQuestion(box);
  const count = asked(box);
  const mark = `${count}:${label}`;
  if (!label || mark === answered) return { said: 'nothing' };
  const choices = seen('.singleselect-radiobutton-container .ssrc__label', box);
  const writes = seen('.textArea[contenteditable=true]', box)[0];
  if (choices.length === 0 && !writes) return { said: 'nothing' };
  const options = choices.map(textOf);
  const question = {
    label,
    isRequired: true,
    kind: choices.length > 0 ? ('one' as const) : ('text' as const),
    options,
  };
  const plan = planFor(question, fields, answers);
  if (plan.do !== 'fill') {
    return { said: 'needs', reason: 'question', questions: [toAsk(question)] };
  }
  const value = plan.values[0] ?? '';
  answered = mark;
  if (choices.length > 0) {
    choices[options.findIndex((it) => normal(it) === normal(value))]?.click();
  } else if (writes) {
    writes.focus();
    writes.textContent = value;
    writes.dispatchEvent(new InputEvent('input', { bubbles: true }));
  }
  await wait(200);
  // Not saved, or no next question: we look on, and time ends it as "could not confirm".
  await save(box, count);
  return { said: 'nothing' };
}

export const naukri: Recipe = {
  site: 'naukri',
  form: () => (/^\/job-listings-/.test(location.pathname) ? document.body : null),
  open: async () => {
    if (!/^\/job-listings-/.test(location.pathname)) return { reason: 'changed_page' };
    const found = await until(() => {
      if (naukri.already?.()) return 'already';
      if (named(/^(login|register) to apply$/).length > 0) return 'sign_in';
      if (named(ELSEWHERE).length > 0) return 'elsewhere';
      return naukri.button() ? 'form' : null;
    }, 15_000);
    if (found === 'already' || found === 'form') return found;
    if (found === 'sign_in') return { reason: 'sign_in' };
    const link = named(ELSEWHERE)[0];
    if (found === 'elsewhere' && link) return { leave: link };
    return { reason: 'changed_page' };
  },
  already: () =>
    // While the chat is open the application has not gone, whatever the button says.
    !chat() && (named(/^applied$/).length > 0 || seen('#already-applied').length > 0)
      ? 'Naukri says you have applied'
      : null,
  isAsking: () => chat() !== null,
  resumePlaces: () =>
    all('.chatbot_Drawer,[id*=ChatbotContainer],[role=dialog],.apply-button-container'),
  attach: null,
  controls: () => [],
  button: () => {
    const found = named(/^(apply|apply now|i am interested)$/);
    // Two different buttons to apply with is a page this recipe does not know.
    const byId = found.filter((it) => it.id === 'apply-button');
    return byId[0] ?? (found.length === 1 ? (found[0] ?? null) : null);
  },
  confirmed: () => {
    const place = seen(PLACES).find((it) => DONE.test(normal(textOf(it))));
    return place ? (DONE.exec(normal(textOf(place)))?.[0] ?? null) : null;
  },
  talk: async (talk) => {
    const box = chat();
    return box ? answerNext(box, talk) : { said: 'nothing' };
  },
};
