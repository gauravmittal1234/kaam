/**
 * LinkedIn, Easy Apply: a window over the job, in steps. NOT SEEN by us: LinkedIn shows it only to
 * people who are signed in. The names, labels and words here come from open-source projects that
 * keep copies of the real window, read on 31 December 2026; RECIPES.md lists each of them, and
 * what is assumed. It must be tried by hand first. Labels and roles go before class names, which
 * LinkedIn has begun to make up anew.
 */
import {
  addToList,
  all,
  deep,
  isSeen,
  missed,
  mustAsk,
  one,
  plainFields,
  said,
  until,
} from '../dom';
import { nationalNumber, normal, pickDialCode } from '../match';
import type { Control, Recipe } from '../recipe';
import { stopSign } from '../signs';

const seen = (where: string, root?: ParentNode) =>
  (root ? all(where, root) : deep(where)).filter(isSeen);
/** What a button is called: its label for screen readers, or else its words. */
const isNamed = (it: HTMLElement, words: RegExp) =>
  words.test(normal(it.getAttribute('aria-label') || it.innerText));
const pressable = (words: RegExp, root?: ParentNode) =>
  seen('button,a[href],a[role=button]', root).find(
    (it) => isNamed(it, words) && !(it as HTMLButtonElement).disabled,
  ) ?? null;

const SEND = /^submit application$/;
const NEXT = /^(continue to next step|next|review your application|review)$/;
const DIALOG = '[role=dialog],dialog[open]';

/** The window of this application. The one that says it was sent has no such button. */
const form = () => seen(DIALOG).find((it) => pressable(SEND, it) ?? pressable(NEXT, it)) ?? null;

/** Not the buttons of other jobs in a list beside this one. */
const isThisJob = (it: HTMLElement) =>
  !it.closest('[data-occludable-job-id],[componentkey^="job-card"],aside,[role=dialog]');
const easy = () =>
  seen('button,a[href]').find((it) => isThisJob(it) && isNamed(it, /^easy apply( to .+)?$/)) ??
  null;
const outside = () =>
  seen('button,a[href]').find(
    (it) => isThisJob(it) && isNamed(it, /^(apply to .+ on company (web)?site|apply)$/),
  ) ?? null;

const line = (words: RegExp) =>
  seen('span,p,h2,h3,[role=alert]').find(
    (it) => isThisJob(it) && it.childElementCount === 0 && words.test(normal(it.textContent ?? '')),
  );
/** Its reminder about unsafe jobs. It is written for them to read, so they press it away. */
const reminder = () => !form() && pressable(/^continue applying$/) !== null;

const UPLOADS = '[class*=jobs-document-upload]';
/** The resume's box and the tick for following the company are no questions. */
const isQuestion = (it: HTMLElement) =>
  !it.closest(UPLOADS) && !/follow-?company/i.test(`${it.id} ${it.getAttribute('name')}`);
const files = (box: ParentNode) => all<HTMLInputElement>('input[type=file]', box);
const isLetter = (it: HTMLInputElement) =>
  /cover/i.test(`${it.id} ${it.name} ${said(it.labels?.[0])}`);
const resumeInput = () => {
  const box = form();
  return (box && files(box).find((it) => !isLetter(it))) ?? null;
};

const fieldsOf = (box: HTMLElement) =>
  plainFields(box, isQuestion).map((it) => ({ ...it, control: named(it.block, it.control, box) }));
/** The number of a phone and the code of its country are two fields here. */
function named(block: HTMLElement, control: Control, box: HTMLElement): Control {
  const id = one('input,select', block)?.id ?? '';
  if (/phoneNumber-country$/.test(id)) {
    return {
      ...control,
      field: 'phone',
      choose: async (phone) => {
        const code = pickDialCode(phone, await control.options());
        return code !== null && control.put([code]);
      },
    };
  }
  if (/phoneNumber-nationalNumber$/.test(id)) {
    const code = one<HTMLSelectElement>('select[id$="phoneNumber-country"]', box);
    return {
      ...control,
      field: 'phone',
      put: async ([phone = '']) =>
        control.put([nationalNumber(phone, code?.selectedOptions[0]?.text ?? '')]),
    };
  }
  return control;
}

export const linkedin: Recipe = {
  site: 'linkedin',
  form,
  open: async (press) => {
    const found = await until(() => {
      if (form()) return 'form';
      // The page that LinkedIn shows to people who are not signed in.
      if (one('[data-tracking-control-name^="public_jobs"]')) return 'out';
      if (linkedin.already?.()) return 'already';
      if (easy()) return 'easy';
      if (line(/^no longer accepting applications$/)) return 'over';
      return outside() ? 'outside' : null;
    }, 15_000);
    if (found === 'form' || found === 'already') return found;
    if (found === 'out') return { reason: 'sign_in' };
    if (found === 'over') return { reason: 'changed_page', detail: 'over' };
    const link = outside();
    if (found === 'outside' && link) return { leave: link };
    const button = easy();
    if (!button) return { reason: 'changed_page' };
    const look = () => (stopSign() ? 'stop' : form() ? 'form' : null);
    let came = await press(button, () => look() ?? (reminder() ? 'reminder' : null));
    if (came === 'reminder') came = await press(null, look);
    return came === 'form' ? 'form' : (stopSign() ?? { reason: 'changed_page' });
  },
  already: () =>
    !easy() && line(/^(applied( \d+)? .*\bago|application submitted)$/)
      ? 'LinkedIn says you have applied'
      : null,
  step: () => {
    const box = form();
    if (!box) return '';
    const progress = one('[role=progressbar],progress,[aria-label*="progress"]', box);
    return [
      progress?.getAttribute('aria-valuenow') ?? progress?.getAttribute('aria-label') ?? '',
      ...seen('h3', box).map(said),
      ...fieldsOf(box).map(({ control }) => control.label),
      pressable(SEND, box) ? 'send' : '',
    ].join('|');
  },
  next: () => {
    const box = form();
    return box && !pressable(SEND, box) ? pressable(NEXT, box) : null;
  },
  takesFileHere: () => resumeInput() !== null,
  attach: async (file) => {
    const [box, input] = [form(), resumeInput()];
    return box !== null && input !== null && addToList(form, input, file);
  },
  controls: (box) => [
    ...fieldsOf(box).map(({ control }) => control),
    ...missed(box, fieldsOf(box), isQuestion),
    ...files(box)
      .filter((it) => isLetter(it) && it.required)
      .flatMap(() => mustAsk({ label: 'Cover letter', isRequired: true, field: null })),
  ],
  known: (box) => [...fieldsOf(box).map(({ block }) => block), ...all(UPLOADS, box)],
  wrong: () => {
    const box = form();
    return box
      ? fieldsOf(box)
          .filter(({ isWrong }) => isWrong())
          .map(({ control }) => control)
      : [];
  },
  tidy: () => {
    // Ticked by LinkedIn, not by them.
    const follow = deep<HTMLInputElement>('input[type=checkbox][id*="follow-company"]')[0];
    if (follow?.checked) follow.click();
  },
  button: () => {
    const box = form();
    return box ? pressable(SEND, box) : null;
  },
  confirmed: () => {
    for (const it of seen(`${DIALOG},[role=alert]`)) {
      if (pressable(SEND, it) ?? pressable(NEXT, it)) continue;
      const words =
        /your application was sent( to [^!.]{1,80})?|application (sent|submitted)/i.exec(
          it.innerText,
        );
      if (words) return words[0].trim();
    }
    return null;
  },
};
