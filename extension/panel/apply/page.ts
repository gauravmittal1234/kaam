/**
 * Runs in the tab of one approved application. It asks the worker what to do, fills in the form
 * in the open, and presses only when it is told to, once. It sends Rolish nothing itself.
 */
import type { RunnerSite } from './contract';
import { all, goOn, halt, Halted, isHalt, leftOver, until, wait } from './dom';
import {
  fieldOf,
  fieldValue,
  isSensitive,
  planFor,
  QUESTIONS_MAX,
  toAsk,
  type Question,
} from './match';
import type { Again, Fill, FromPage, Halt, Told, ToProfile } from './messages';
import {
  fileNameFor,
  toFile,
  type Control,
  type Heard,
  type Leave,
  type Press,
  type Recipe,
  type Stop,
  type Talk,
} from './recipe';
import { help } from './help';
import { ashby } from './recipes/ashby';
import { greenhouse } from './recipes/greenhouse';
import { lever } from './recipes/lever';
import { indeed } from './recipes/indeed';
import { linkedin } from './recipes/linkedin';
import { naukri } from './recipes/naukri';
import { showSign, type SignState } from './sign';
import { captcha, code, stopSign, wrongFields } from './signs';
import { describeForm } from './details';
import { describeProfile, findField, isProved, otherResume, put, shownNow } from './resume-part';
import { isProfile } from './resume-page';
import { APPLY_SITES, isOnSite, placeOf } from './sites';

/** On the others the person applies, and `help.ts` puts in what is certain. */
const RECIPES: Partial<Record<RunnerSite, Recipe>> = {
  ...{ greenhouse, lever, ashby, naukri, linkedin, indeed },
};

const say = async (message: FromPage): Promise<Told> =>
  ((await chrome.runtime.sendMessage(message)) as Told | undefined) ?? { do: 'nothing' };
const sign = (state: SignState) =>
  showSign(state, () => {
    halt();
    void say({ kind: 'apply:stop' }).catch(() => undefined);
    sign(hasPressed ? 'halted' : 'stopped');
  });

/** Here, or in the run before this one. */
let hasPressed = false;

/** Fill in one field. False: the page did not take it, so nobody has answered it. */
async function fillOne(control: Control, told: Fill): Promise<'done' | 'ask' | 'skip'> {
  const options = control.kind === 'text' ? [] : await control.options();
  const plan = planFor({ ...control, options }, told.fields, told.answers);
  if (plan.do === 'fill' && (await control.put(plan.values))) return 'done';
  if (!isSensitive(control.label)) {
    const key = control.field ?? fieldOf(control.label);
    const value = key ? fieldValue(key, told.fields) : null;
    if (value && (await control.choose?.(value))) return 'done';
    // A portal fills in what they told it before, in their own account. That is their answer.
    if (plan.do !== 'fill' && APPLY_SITES[told.site].needsAccount && control.current?.()) {
      return 'done';
    }
  }
  return control.isRequired ? 'ask' : 'skip';
}

type Filled = 'ready' | 'already' | 'profile' | Leave | (Stop & { questions?: Question[] });
const STEPS = 20;
/** How long a step waits for their hand. */
const HAND = 3.5 * 60_000;

const press: Press = async (onward, look) => {
  if (onward) {
    if (isHalt()) throw new Halted();
    // Whatever a recipe hands over: the last button has its own road, further down.
    if (onward === RECIPES[current]?.button()) throw new Error('This is the last press.');
    onward.click();
    const found = await until(look, 8000);
    if (found) return found;
  }
  sign('next');
  await say({ kind: 'apply:step', isWaiting: true });
  const later = await until(look, HAND);
  sign('filling');
  await say({ kind: 'apply:step', isWaiting: false });
  return later;
};

async function fill(recipe: Recipe, told: Fill): Promise<Filled> {
  // Before anything else, and again after every step that takes time.
  const before = stopSign();
  if (before) return before;
  const opened = await recipe.open(press);
  if (opened === 'already') return 'already';
  const stop = stopSign();
  if (stop) return stop;
  if (opened !== 'form') return opened;
  if (told.needsProfile) return 'profile';

  let { isAttached } = told;
  for (let count = 0; count < STEPS; count += 1) {
    const form = recipe.form();
    if (!form) return stopSign() ?? { reason: 'changed_page' };
    if (recipe.attach && !isAttached && (!recipe.next || recipe.takesFileHere?.())) {
      const { resume, company } = told;
      const name = resume && (recipe.next ? fileNameFor(resume.name, company) : resume.name);
      if (!resume || !name || !(await recipe.attach(toFile({ ...resume, name })))) {
        return stopSign() ?? { reason: 'changed_page', detail: 'no_resume' };
      }
      isAttached = true;
      if (recipe.next) await say({ kind: 'apply:step', isAttached });
    }
    const stopped = await fillStep(recipe, form, told);
    if (stopped) return stopped;
    if (recipe.button()) {
      // A form that never asked for the resume would send another one, or none.
      if (recipe.attach && !isAttached) return { reason: 'changed_page', detail: 'no_resume' };
      recipe.tidy?.();
      if (isOtherShown(recipe, told.profileName)) return { reason: 'resume_not_updated' };
      return 'ready';
    }
    const next = recipe.next?.();
    if (!next) return { reason: 'changed_page' };
    const here = recipe.step?.();
    const moved = await press(next, () => {
      if (stopSign()) return 'stop';
      if (recipe.wrong?.().length) return 'wrong';
      return recipe.form() && recipe.step?.() !== here ? 'on' : null;
    });
    if (moved === null) return { reason: 'changed_page', detail: 'slow' };
    if (moved === 'stop') return stopSign() ?? { reason: 'changed_page' };
    if (moved === 'wrong') return ask(recipe.wrong?.() ?? []);
    await say({ kind: 'apply:step' });
  }
  return { reason: 'changed_page' };
}

/** The page names a resume that it will send, and it is not the one for this job. */
const isOtherShown = (recipe: Recipe, name: string | null): boolean =>
  name !== null && otherResume(recipe.resumePlaces?.() ?? [], name) !== null;

/** On their profile: the resume, and nothing else. */
async function updateResume(told: ToProfile): Promise<void> {
  const fail = async (stop: Stop | null) => {
    sign(stop ? 'yours' : 'not_updated');
    await say({
      ...{ kind: 'apply:needs', isUnsent: true, reason: stop?.reason ?? 'resume_not_updated' },
      ...(stop ? {} : { form: describeProfile(Object.values(theirFields)) }),
    });
  };
  if (!isProfile(location.pathname)) return fail(stopSign());
  sign(told.why === 'usual' ? 'putting_back' : 'updating');
  if (told.step === 'check') {
    const isThere = await until(() => stopSign() ?? isProved(shownNow(), told), 20_000, 250);
    const { fileName, date } = shownNow();
    if (isThere !== true || !fileName || !date) {
      return fail(isThere && isThere !== true ? isThere : null);
    }
    sign(told.why === 'usual' ? 'is_back' : 'updated');
    await say({ kind: 'apply:shown', fileName, shownDate: date });
    return;
  }
  const field = await findField();
  if (!(field instanceof HTMLInputElement)) return fail(field);
  if (isHalt()) throw new Halted();
  const given = await say({ kind: 'apply:put', before: shownNow() });
  if (given.do !== 'file') return;
  if (isHalt() || !field.isConnected) return fail(null);
  const heard = await put(field, toFile(given.file));
  if (typeof heard !== 'string') return fail(heard);
  if (heard === 'refused') return fail(null);
  await say({ kind: 'apply:given', isTaken: heard === 'taken' });
}

const questionOf = async (control: Control) =>
  toAsk({
    label: control.label,
    options: control.kind === 'text' ? [] : await control.options(),
  });
const ask = async (controls: Control[]): Promise<Stop & { questions?: Question[] }> => ({
  reason: 'question',
  questions: await Promise.all(controls.slice(0, QUESTIONS_MAX).map(questionOf)),
});

/** What is in front now. Null: all of it is filled in, and the page has nothing against it. */
async function fillStep(
  recipe: Recipe,
  form: HTMLElement,
  told: Fill,
): Promise<(Stop & { questions?: Question[] }) | null> {
  const unanswered: Control[] = [];
  let isByHand = false;
  if (recipe.attach) {
    const controls = recipe.controls(form);
    // A form in which we see no name and no address is not the one we know.
    const isKnown = controls.some(
      ({ field }) => field && ['email', 'full', 'first'].includes(field),
    );
    if (!recipe.next && !isKnown) return { reason: 'changed_page' };
    // An answer can bring up another question, so the form is read again until nothing is new.
    const met = new Set<string>();
    for (let round = 0; round < 4; round += 1) {
      const known = recipe.known?.(form) ?? blocksOf(form);
      const fresh = named([...recipe.controls(form), ...leftOver(form, known)]).filter(
        ([name]) => !met.has(name),
      );
      if (fresh.length === 0) break;
      for (const [name, control] of fresh) {
        if (isHalt()) throw new Halted();
        met.add(name);
        if ((await fillOne(control, told)) === 'ask') {
          // An answer given in Rolish would not help: nobody here could put it in.
          if (control.byHand) isByHand = true;
          unanswered.push(control);
        }
      }
    }
  }
  const after = stopSign();
  if (after) return after;
  if (isByHand) return { reason: 'changed_page', detail: 'by_hand' };
  if (unanswered.length > 0) return ask(unanswered);
  // The page may have changed something back, or thinks a value is wrong.
  await wait(300);
  if (recipe.attach && wrongFields(form).length > 0) return { reason: 'changed_page' };
  return null;
}
/** Two fields may have the same words over them: the first and the second of that name. */
function named(controls: Control[]): [string, Control][] {
  const seen = new Map<string, number>();
  return controls.map((control) => {
    const count = (seen.get(control.label) ?? 0) + 1;
    seen.set(control.label, count);
    return [`${control.label} ${count}`, control];
  });
}
/** What the recipes read themselves. Anything required outside of these is asked about. */
const blocksOf = (form: HTMLElement) =>
  all(
    '.field-wrapper,.phone-input,fieldset.checkbox,li.application-question,.ashby-application-form-field-entry',
    form,
  );

/** For the panel, so that they can send it to us. Never the reason that something fails. */
let theirFields: Record<string, string> = {};
function describe(): string {
  try {
    const root = RECIPES[current]?.form() ?? document.body;
    return describeForm(root, placeOf(current).name, theirFields);
  } catch {
    return '';
  }
}

async function needs(stop: Stop & { questions?: Question[] }, isUnsent: boolean): Promise<void> {
  sign(stop.reason === 'question' ? 'question' : 'yours');
  const mine = turn;
  await say({
    kind: 'apply:needs',
    reason: stop.reason,
    isUnsent,
    ...(stop.detail ? { detail: stop.detail } : {}),
    ...(stop.questions ? { questions: stop.questions } : {}),
    ...(stop.reason === 'changed_page' ? { form: describe() } : {}),
  });
  if (mine === turn) await lookOn(null);
}

/** The person has it now. If they send it here themselves, Rolish is told, so it never goes twice. */
async function lookOn(site: RunnerSite | null): Promise<void> {
  isOver = true;
  const mine = turn;
  const recipe = RECIPES[site ?? current];
  for (const end = Date.now() + LOOK_ON; Date.now() < end && mine === turn;) {
    const proof = recipe?.confirmed();
    if (proof) {
      sign('sent');
      await say({ kind: 'apply:confirmed', proof });
      return;
    }
    await wait(1000);
  }
}
const LOOK_ON = 60 * 60_000;
let current: RunnerSite = 'greenhouse';

async function watch(recipe: Recipe, told: Extract<Told, { do: 'watch' }>): Promise<void> {
  const { isResumed } = told;
  hasPressed = true;
  let shown: SignState | null = null;
  const show = (state: SignState) => {
    if (state !== shown) sign((shown = state));
  };
  const showWork = () => {
    if (!isHalt()) show(isResumed || recipe.talk ? 'answering' : 'checking');
  };
  showWork();
  let { until: end } = told;
  let isWaiting = false;
  for (;;) {
    // On a later visit the site may only say that they have applied. It is the same news.
    const proof = recipe.confirmed() ?? (isResumed ? (recipe.already?.() ?? null) : null);
    if (proof) {
      sign('sent');
      await say({ kind: 'apply:confirmed', proof });
      return;
    }
    const waits = captcha() ? 'captcha' : code() ? 'code' : null;
    if (isOtherShown(recipe, told.profileName)) {
      // It was pressed, so nobody can say more than "look there". Nothing more is answered.
      show('other_resume');
      await say({ kind: 'apply:silent' });
      return lookOn(null);
    }
    if (waits && !isWaiting) {
      // It is theirs to solve, here, in the page. We only wait, and look for the confirmation.
      isWaiting = true;
      show('yours');
      const answer = await say({ kind: 'apply:waits', reason: waits });
      if (answer.do === 'watch') end = answer.until;
    }
    if (!waits) {
      isWaiting = false;
      showWork();
      const stop = stopSign();
      if (stop?.reason === 'blocked') return needs(stop, true);
      const heard = await talk(recipe, told);
      if (heard?.said === 'needs') return needs(heard, true);
    }
    if (Date.now() > end) {
      show('unsure');
      await say({ kind: 'apply:silent' });
      // It may still come, or they may still press.
      return lookOn(null);
    }
    await wait(400);
  }
}

/**
 * All is ready, and the last press is theirs. Rolish knows it as "needs you". Where a site asks
 * more after that press, their answers go on being given, and what is missing they write there.
 */
async function handOver(
  recipe: Recipe,
  told: Talk & { profileName: string | null },
): Promise<void> {
  isOver = true;
  hasPressed = true;
  const mine = turn;
  let shown: SignState | null = null;
  const show = (state: SignState) => {
    if (state !== shown && !isHalt()) sign((shown = state));
  };
  let isTalking = true;
  let pressedAt = 0;
  for (const end = Date.now() + LOOK_ON; Date.now() < end && mine === turn; await wait(400)) {
    const proof = recipe.confirmed();
    if (proof) {
      sign('sent');
      await say({ kind: 'apply:confirmed', proof });
      return;
    }
    if (captcha() || code()) {
      show('yours');
    } else if (isOtherShown(recipe, told.profileName)) {
      show('other_resume');
    } else if (recipe.isAsking?.()) {
      if (isTalking) show('answering');
      const heard = isTalking ? await talk(recipe, told) : undefined;
      if (heard?.said === 'needs') {
        isTalking = false;
        show('question');
      }
    } else if (recipe.button()) {
      pressedAt = 0;
      show(recipe.talk ? 'apply' : 'check');
    } else {
      pressedAt ||= Date.now();
      show(Date.now() - pressedAt < 60_000 ? 'checking' : 'unsure');
    }
  }
}

/** After Stop nothing more is answered. The page is still watched for its confirmation. */
async function talk(recipe: Recipe, told: Talk): Promise<Heard | undefined> {
  if (isHalt()) return undefined;
  try {
    return await recipe.talk?.(told);
  } catch (error) {
    if (error instanceof Halted) return undefined;
    throw error;
  }
}

/** To the company's own page. The worker sees where it leads, and goes on there or stops. */
async function leave(link: HTMLElement): Promise<void> {
  const href =
    link instanceof HTMLAnchorElement && link.href.startsWith('https:') ? link.href : null;
  sign('left');
  const told = await say({ kind: 'apply:away', href });
  if (told.do === 'leave') link.click();
  // The signs of life go on, so that the worker does not wait for a page that never opens.
  await wait(35_000);
}

async function work(told: Told): Promise<void> {
  if (told.do === 'theirs') {
    current = told.site;
    return lookOn(told.site);
  }
  if (told.do === 'watch') {
    current = told.site;
    const known = RECIPES[told.site];
    return known && watch(known, told);
  }
  if (told.do === 'profile') return updateResume(told);
  if (told.do === 'help') {
    current = told.site;
    const mine = turn;
    // It is theirs, for as long as they like: no signs of life.
    isOver = true;
    return help(told, RECIPES[told.site] ?? null, { say, isMine: () => mine === turn });
  }
  if (told.do !== 'fill' || !isOnSite(told.site, location.href)) return;
  current = told.site;
  theirFields = told.fields;
  const recipe = RECIPES[told.site];
  if (!recipe) return;
  sign('filling');
  const filled = await fill(recipe, told);
  if (filled === 'already') {
    sign('sent');
    await say({ kind: 'apply:confirmed', proof: 'The site says you have already applied' });
    return;
  }
  if (filled === 'profile') {
    sign('updating');
    await say({ kind: 'apply:profile' });
    // The worker goes on to their profile. If it cannot, it has ended this.
    await wait(35_000);
    return;
  }
  if (filled !== 'ready') return 'leave' in filled ? leave(filled.leave) : needs(filled, true);
  if (isHalt()) throw new Halted();
  sign('sending');
  const next = await say({ kind: 'apply:ready' });
  const { site, fields, answers, profileName } = told;
  const looking = { do: 'watch', site, fields, answers, profileName, isResumed: false } as const;
  if (next.do === 'yours') return handOver(recipe, looking);
  if (next.do !== 'press' || isHalt() || hasPressed) {
    sign('stopped');
    if (next.do === 'press') await say({ kind: 'apply:held' });
    return;
  }
  // The page had time to change while Rolish was told.
  const stop = stopSign();
  const button = recipe.button();
  if (stop || !button) return needs(stop ?? { reason: 'changed_page' }, true);
  hasPressed = true;
  button.click();
  await watch(recipe, { ...looking, until: next.until });
}

/** Signs of life keep the worker's clock going, also when Chrome has put it to sleep. */
let isOver = false;
async function beat(mine: number): Promise<void> {
  while (!isOver && mine === turn) {
    await wait(5000);
    await say({ kind: 'apply:beat' }).catch(() => undefined);
  }
}

/** Counts up when this page is asked to begin again. What ran before then ends by itself. */
let turn = 0;
async function begin(): Promise<void> {
  const mine = ++turn;
  isOver = false;
  goOn();
  try {
    const told = await say({ kind: 'apply:hello' });
    if (told.do === 'nothing') return;
    void beat(mine);
    await work(told);
  } catch (error) {
    if (hasPressed) sign(error instanceof Halted ? 'halted' : 'unsure');
    else if (error instanceof Halted) sign('stopped');
    // Anything else: we do not know this page. Before the press that is all there is to say.
    else await needs({ reason: 'changed_page' }, true).catch(() => undefined);
  } finally {
    if (mine === turn) isOver = true;
  }
}

const mine = globalThis as { rolishApplies?: true };
if (!mine.rolishApplies) {
  mine.rolishApplies = true;
  chrome.runtime.onMessage.addListener((message: Halt | Again, _sender, answer) => {
    if (message?.kind === 'apply:halt') halt();
    if (message?.kind === 'apply:again') {
      answer(true);
      void begin();
    }
  });
  void begin();
}
