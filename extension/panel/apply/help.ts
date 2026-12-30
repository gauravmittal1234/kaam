/**
 * Sites whose form we do not know. The person applies: they press "Apply", every "Next" and
 * "Send". Rolish puts in the few things it is certain of (`certain.ts`), marks what it left, and
 * asks at the end whether it went through. Nothing in this file presses anything, and nothing is
 * done on a page that asks for a sign-in, a check or a code.
 */
import { certain } from './certain';
import { all, halt, isHalt, isSeen, plainFields, setFile, textOf, wait } from './dom';
import { normal } from './match';
import type { FromPage, HelpTold, Told } from './messages';
import { fileNameFor, toFile, type Recipe } from './recipe';
import { showSign, type SignMore, type SignState } from './sign';
import { stopSign } from './signs';

const LONGEST = 60 * 60_000;
/** After their press the page may take a moment to show the next part of the form. */
const SETTLED = 2500;

const SEND = /\b(apply|submit|send)\b/;
const ON = /\b(next|continue|proceed|save|review|start|verify|register|sign ?in|log ?in)\b/;
/** Not every form on a job's page is for the job. */
const NOT_OURS = /\b(job alerts?|newsletter|subscribe|feedback|report this|refer a friend)\b/;
const ELSEWHERE = 'header,nav,footer,[role=search],[role=navigation],[role=banner]';
const WINDOWS = 'dialog[open],[role=dialog],[aria-modal=true],[class*=modal i],[class*=drawer i]';
const BUTTONS = 'button,[role=button],input[type=submit],input[type=button]';
const FILES = 'input[type=file]';

const wordsOf = (it: Element) =>
  normal(
    it instanceof HTMLInputElement ? it.value : textOf(it) || it.getAttribute('aria-label') || '',
  );

/** What they pressed, by its words. Null: something else on the page. */
function pressedOn(target: EventTarget | null): 'send' | 'on' | null {
  if (!(target instanceof Element) || target.closest(ELSEWHERE)) return null;
  const words = wordsOf(target.closest(`${BUTTONS},a`) ?? target);
  if (words.length > 40) return null;
  return SEND.test(words) ? 'send' : ON.test(words) ? 'on' : null;
}

/** The form that their press has brought up. Fields that stood there before are not part of it. */
function formNow(before: ReadonlySet<Element>): HTMLElement | null {
  const isOurs = (it: HTMLElement) => !before.has(it) && !it.closest(ELSEWHERE);
  return (
    [...all(WINDOWS), ...all('form'), ...all('main,[role=main]')].find(
      (box) =>
        isSeen(box) &&
        (plainFields(box, isOurs).length > 0 || all(FILES, box).some(isOurs)) &&
        all(BUTTONS, box).some(
          (it) =>
            isSeen(it) &&
            /\b(send|submit|apply|next|continue|proceed|save|review)\b/.test(wordsOf(it)),
        ) &&
        !NOT_OURS.test(normal(textOf(box)).slice(0, 400)),
    ) ?? null
  );
}

const typeOf = (it: HTMLElement) =>
  it instanceof HTMLInputElement ? it.type : it.tagName.toLowerCase();

/** The one place for a resume. A second file, or one without words, is theirs. */
function resumeField(form: HTMLElement, isOurs: (it: HTMLElement) => boolean) {
  const found = all<HTMLInputElement>(FILES, form).filter((it) => {
    let box: HTMLElement = it;
    // As far up as there are words, and no other field.
    while (box.parentElement && box !== form && !textOf(box)) box = box.parentElement;
    const words = normal(
      `${textOf(it.labels?.[0])} ${it.getAttribute('aria-label') ?? ''} ${it.name} ${textOf(box).slice(0, 200)}`,
    );
    const takesPdf = !it.accept || /pdf|\*\/\*/i.test(it.accept);
    return (
      isOurs(it) &&
      !it.disabled &&
      takesPdf &&
      /\b(resume|cv)\b/.test(words) &&
      !/\bcover\b/.test(words)
    );
  });
  return found.length === 1 ? (found[0] as HTMLInputElement) : null;
}

/** A dashed line around what is theirs, until there is something in it. */
const marked = new Map<HTMLElement, { outline: string; offset: string }>();
function mark(it: HTMLElement): void {
  if (marked.has(it)) return;
  marked.set(it, { outline: it.style.outline, offset: it.style.outlineOffset });
  it.style.outline = '2px dashed #d98200';
  it.style.outlineOffset = '2px';
}
function unmark(it: HTMLElement): void {
  const was = marked.get(it);
  if (!was) return;
  it.style.outline = was.outline;
  it.style.outlineOffset = was.offset;
  marked.delete(it);
}
const unmarkAll = () => [...marked.keys()].forEach(unmark);

interface Tally {
  filled: number;
  /** What is still empty and theirs. */
  left: HTMLElement[];
}

/** One look over the form. What was tried once is not touched again: from then on it is theirs. */
async function fillIn(
  form: HTMLElement,
  told: HelpTold,
  met: Set<HTMLElement>,
  before: ReadonlySet<Element>,
): Promise<Tally> {
  const isOurs = (it: HTMLElement) => !before.has(it) && !it.closest(ELSEWHERE);
  let filled = 0;
  const file = resumeField(form, isOurs);
  if (file && !met.has(file)) {
    met.add(file);
    if (told.resume && file.files?.length === 0) {
      const name = fileNameFor(told.resume.name, told.company);
      setFile(file, toFile({ ...told.resume, name }));
      filled += 1;
    }
  }
  // An answer can bring up another question, so it is read again on the next look.
  for (const { block, fields, control } of plainFields(form, isOurs)) {
    const [field] = fields;
    if (!field || met.has(field) || isHalt()) continue;
    fields.forEach((it) => met.add(it));
    // What stands there already is their own, from their account.
    if (control.current?.()) continue;
    const options = control.kind === 'text' ? [] : await control.options();
    const hint = `${field.getAttribute('placeholder') ?? ''} ${textOf(block).slice(0, 200)}`;
    const values = certain(
      { label: control.label, kind: control.kind, options, type: typeOf(field), hint },
      told.fields,
      told.answers,
    );
    if (values && (await control.put(values))) filled += 1;
  }
  const files = all<HTMLInputElement>(FILES, form).filter(
    (it) => isOurs(it) && !it.disabled && it.files?.length === 0,
  );
  const left = [
    ...plainFields(form, isOurs)
      .filter(({ control }) => !control.current?.())
      .map(({ fields, block }) => {
        const field = fields[0] as HTMLElement;
        // The round of a choice is often drawn by the page, and its own one hidden.
        return fields.length === 1 && isSeen(field) ? field : block;
      }),
    // A button of the page's own often stands for the file field.
    ...files.map((it) => [it, it.labels?.[0], it.parentElement].find((box) => box && isSeen(box))),
  ].filter((it): it is HTMLElement => Boolean(it && isSeen(it)));
  return { filled, left };
}

interface Way {
  say: (message: FromPage) => Promise<Told>;
  /** False once this page was asked to begin again. */
  isMine: () => boolean;
}

export async function help(told: HelpTold, recipe: Recipe | null, way: Way): Promise<void> {
  const { say, isMine } = way;
  let shown = '';
  const sign = (state: SignState, more?: SignMore) => {
    const now = `${state} ${more?.words ?? ''}`;
    if (now === shown) return;
    shown = now;
    showSign(
      state,
      () => {
        halt();
        void say({ kind: 'apply:stop' }).catch(() => undefined);
      },
      more,
    );
  };

  if (told.isFirst) {
    const stop = stopSign();
    if (stop?.reason === 'blocked') {
      sign('yours');
      await say({ kind: 'apply:needs', reason: 'blocked', isUnsent: true });
      return;
    }
    // From here on Rolish knows that this one is theirs.
    if ((await say({ kind: 'apply:ready' })).do !== 'yours') return;
  }

  const here = normal(textOf(document.body));
  /** Another job's page is not helped with this one's papers. */
  const isThisJob =
    told.isFirst ||
    told.led !== null ||
    [told.company, told.title].some((words) => normal(words) && here.includes(normal(words)));
  if (!isThisJob) return;

  const { href } = location;
  const before = new Set<Element>(all(`input,select,textarea`));
  const met = new Set<HTMLElement>();
  let { filled } = told;
  // On a page that their press led to, all of it is new.
  let isOpen = told.led !== null;
  if (isOpen) before.clear();
  let pressed: { at: number; isSend: boolean } | null = told.led && {
    ...{ at: Date.now(), isSend: told.led.isSend },
  };
  let isAsking = false;

  const ended = new AbortController();
  document.addEventListener(
    'click',
    (event) => {
      const on = event.isTrusted && !isHalt() ? pressedOn(event.target) : null;
      if (!on) return;
      if (!isOpen) {
        // What they can see now was there before the form.
        for (const it of all('input,select,textarea')) if (isSeen(it)) before.add(it);
        for (const it of [...before]) if (!isSeen(it)) before.delete(it);
        isOpen = true;
      }
      pressed = { at: Date.now(), isSend: on === 'send' };
      isAsking = false;
      void say({ kind: 'apply:hand', isSend: pressed.isSend, filled }).catch(() => undefined);
    },
    { capture: true, signal: ended.signal },
  );

  const wentThrough = async () => {
    const answer = await say({ kind: 'apply:went' }).catch(() => null);
    if (answer?.do === 'kept' && answer.isHeard) {
      isDone = true;
      sign('sent');
    } else ask('unheard');
  };
  const notYet = () => {
    isAsking = false;
    pressed = null;
  };
  const ask = (state: 'went' | 'unheard') => {
    isAsking = true;
    sign(state, {
      acts: [
        ['Yes', () => void wentThrough()],
        ['Not yet', notYet],
      ],
    });
  };
  let isDone = false;

  try {
    for (const end = Date.now() + LONGEST; Date.now() < end && isMine(); await wait(400)) {
      if (isDone) return;
      if (isHalt()) return void sign('stopped', { words: 'Rolish has stopped helping here' });
      // The page became another one without loading. If their press did not lead there, it ends.
      if (location.href !== href && !pressed && !isAsking) {
        const now = normal(textOf(document.body));
        if (![told.company, told.title].some((it) => normal(it) && now.includes(normal(it)))) {
          isOpen = false;
        }
      }
      const proof = recipe?.confirmed();
      if (proof) {
        sign('sent');
        await say({ kind: 'apply:confirmed', proof });
        return;
      }
      const stop = stopSign();
      if (stop) {
        isAsking = false;
        sign('yours');
        if (stop.reason === 'blocked') return;
        continue;
      }
      const form = isOpen ? formNow(before) : null;
      if (form) {
        isAsking = false;
        const tally = await fillIn(form, told, met, before);
        if (isHalt()) continue;
        filled += tally.filled;
        const { left } = tally;
        for (const it of marked.keys()) if (!left.includes(it)) unmark(it);
        left.forEach(mark);
        sign('helped', {
          words:
            left.length > 0
              ? `${left.length} left for you. Check the rest`
              : 'Check it, then send it yourself',
        });
        continue;
      }
      unmarkAll();
      if (isAsking) continue;
      const isSettled = pressed !== null && Date.now() - pressed.at > SETTLED;
      if (isSettled && (pressed?.isSend || filled > 0)) ask('went');
      else sign('help');
    }
  } finally {
    ended.abort();
    unmarkAll();
  }
}
