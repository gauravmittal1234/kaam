/**
 * Indeed, its own form: the job on in.indeed.com, then a page for each step on
 * smartapply.indeed.com. NOT SEEN by us: it needs a sign-in. The names come from open-source
 * projects that work on it, read on 31 December 2026; RECIPES.md lists them, and what is assumed.
 *
 * One of them says that Indeed does not take a press of these buttons from a script. If that is so
 * we do not get round it: the step waits, and the person presses. The last press is always theirs.
 */
import { addToList, all, isSeen, missed, one, plainFields, textOf, until } from '../dom';
import { normal } from '../match';
import type { Recipe } from '../recipe';
import { stopSign } from '../signs';

const FORM_HOST = 'smartapply.indeed.com';
const isForm = () => location.hostname === FORM_HOST && !isDone();
const isDone = () => /\/post-apply\b/.test(location.pathname);

/** Buttons with `hp-` in their name are put there for bots, and nobody sees them. */
const buttons = () =>
  all<HTMLButtonElement>('button,a[href],[role=button]').filter(
    (it) =>
      isSeen(it) &&
      !it.dataset.testid?.startsWith('hp-') &&
      !it.disabled &&
      it.getAttribute('aria-disabled') !== 'true',
  );
const called = (words: RegExp) => buttons().find((it) => words.test(normal(it.innerText))) ?? null;
const byId = (id: string) => buttons().find((it) => it.dataset.testid === id) ?? null;

const start = () =>
  byId('viewjob-indeed-apply') ??
  buttons().find(({ id }) => id === 'indeedApplyButton') ??
  called(/^(apply now|easily apply|apply with indeed)$/);
const outside = () => called(/^(apply|continue) on company (web)?site$/);
const send = () =>
  byId('submit-application-button') ?? called(/^submit( your)? application$|^submit$/);

const form = () => (isForm() ? (one('main') ?? document.body) : null);
const isQuestion = (it: HTMLElement) => !/captcha/i.test(`${it.id} ${it.getAttribute('name')}`);
const fieldsOf = (box: HTMLElement) => plainFields(box, isQuestion);
const isResumeStep = () => /\/resume-selection\b/.test(location.pathname);
const resumeInput = () => {
  const box = form();
  return isResumeStep() && box ? one<HTMLInputElement>('input[type=file]', box) : null;
};

export const indeed: Recipe = {
  site: 'indeed',
  form,
  open: async (press) => {
    // The form comes in pieces: a heading, then what is asked.
    const ready = () => form() && (send() ?? indeed.next?.() ?? null);
    if (isForm()) return (await until(ready, 20_000)) ? 'form' : { reason: 'changed_page' };
    const found = await until(() => {
      if (indeed.already?.()) return 'already';
      if (start()) return 'start';
      if (outside()) return 'outside';
      return all('h1,h2,h3,p,span,[role=alert]').some(
        (it) => isSeen(it) && /^this job has expired on indeed/.test(normal(it.innerText)),
      )
        ? 'over'
        : null;
    }, 15_000);
    if (found === 'already') return 'already';
    if (found === 'over') return { reason: 'changed_page', detail: 'over' };
    const link = outside();
    if (found === 'outside' && link) return { leave: link };
    const button = start();
    if (!button) return { reason: 'changed_page' };
    // The form is another page, where this script begins anew.
    const came = await press(button, () => (stopSign() ? 'stop' : ready() ? 'form' : null));
    return came === 'form' ? 'form' : (stopSign() ?? { reason: 'changed_page' });
  },
  already: () =>
    !isForm() && !start() && buttonsOff().some((it) => /^applied$/.test(normal(it.innerText)))
      ? 'Indeed says you have applied'
      : null,
  step: () => {
    const box = form();
    if (!box) return '';
    const titles = all('h1,h2', box).filter(isSeen).map(textOf);
    return [location.pathname, ...titles, send() ? 'send' : ''].join('|');
  },
  next: () => {
    if (!isForm() || send()) return null;
    // Indeed offers to add to the profile there. That is not part of the application.
    if (/\/resume-module\/profile-/.test(location.pathname)) return called(/^skip$/);
    return (
      byId('continue-button') ??
      called(/^(continue|next|save and continue|review( your application)?)$/)
    );
  },
  takesFileHere: isResumeStep,
  attach: async (file) => {
    const input = await until(resumeInput, 5000);
    return input !== null && addToList(form, input, file);
  },
  controls: (box) => {
    if (isResumeStep()) return [];
    const found = fieldsOf(box);
    return [...found.map(({ control }) => control), ...missed(box, found, isQuestion)];
  },
  known: (box) => (isResumeStep() ? [box] : fieldsOf(box).map(({ block }) => block)),
  wrong: () => {
    const box = form();
    if (!box || isResumeStep()) return [];
    return fieldsOf(box)
      .filter(({ isWrong }) => isWrong())
      .map(({ control }) => control);
  },
  button: () => (isForm() ? send() : null),
  confirmed: () => {
    const heading = all('h1,h2,[role=alert],[role=status]').find(
      (it) => isSeen(it) && /application (has been )?(submitted|sent)/.test(normal(it.innerText)),
    );
    if (heading) return textOf(heading).slice(0, 200);
    return isDone() ? 'Indeed showed its page after applying' : null;
  },
};

const buttonsOff = () => all<HTMLButtonElement>('button').filter(isSeen);
