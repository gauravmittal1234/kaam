/**
 * Runs in the tab of one approved application. It asks the worker what to do, fills in the form
 * in the open, and presses only when it is told to, once. It sends Rolish nothing itself.
 */
import type { RunnerSite } from './contract';
import { all, goOn, halt, Halted, isHalt, leftOver, wait } from './dom';
import {
  fieldOf,
  fieldValue,
  isSensitive,
  planFor,
  QUESTIONS_MAX,
  toAsk,
  type Question,
} from './match';
import type { Again, Fill, FromPage, Halt, Told } from './messages';
import {
  isStop,
  toFile,
  type Control,
  type Heard,
  type Recipe,
  type Stop,
  type Talk,
} from './recipe';
import { ashby } from './recipes/ashby';
import { greenhouse } from './recipes/greenhouse';
import { lever } from './recipes/lever';
import { naukri } from './recipes/naukri';
import { showSign, type SignState } from './sign';
import { captcha, code, stopSign, wrongFields } from './signs';
import { isOnSite } from './sites';

const RECIPES: Record<RunnerSite, Recipe> = { greenhouse, lever, ashby, naukri };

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
  if (control.choose && !isSensitive(control.label)) {
    const key = control.field ?? fieldOf(control.label);
    const value = key ? fieldValue(key, told.fields) : null;
    if (value && (await control.choose(value))) return 'done';
  }
  return control.isRequired ? 'ask' : 'skip';
}

type Filled = 'ready' | 'already' | (Stop & { questions?: Question[] });
async function fill(recipe: Recipe, told: Fill): Promise<Filled> {
  // Before anything else, and again after every step that takes time.
  const before = stopSign();
  if (before) return before;
  const opened = await recipe.open();
  if (opened === 'already') return 'already';
  const stop = stopSign();
  if (stop) return stop;
  if (isStop(opened)) return opened;
  const form = recipe.form();
  if (!form) return { reason: 'changed_page' };

  if (recipe.attach) {
    if (!told.resume || !(await recipe.attach(toFile(told.resume)))) {
      return stopSign() ?? { reason: 'changed_page', detail: 'no_resume' };
    }
  }
  const unanswered: Question[] = [];
  let isByHand = false;
  if (recipe.attach) {
    const controls = recipe.controls(form);
    // A form in which we see no name and no address is not the one we know.
    if (
      !['email', 'full'].some((key) => controls.some((it) => it.field === key)) &&
      !controls.some((it) => it.field === 'first')
    ) {
      return { reason: 'changed_page' };
    }
    // An answer can bring up another question, so the form is read again until nothing is new.
    const met = new Set<string>();
    for (let round = 0; round < 4; round += 1) {
      const fresh = named([...recipe.controls(form), ...leftOver(form, blocksOf(form))]).filter(
        ([name]) => !met.has(name),
      );
      if (fresh.length === 0) break;
      for (const [name, control] of fresh) {
        if (isHalt()) throw new Halted();
        met.add(name);
        if ((await fillOne(control, told)) === 'ask') {
          // An answer given in Rolish would not help: nobody here could put it in.
          if (control.byHand) isByHand = true;
          const options = control.kind === 'text' ? [] : await control.options();
          unanswered.push(toAsk({ label: control.label, options }));
        }
      }
    }
  }
  const after = stopSign();
  if (after) return after;
  if (isByHand) return { reason: 'changed_page', detail: 'by_hand' };
  if (unanswered.length > 0) {
    return { reason: 'question', questions: unanswered.slice(0, QUESTIONS_MAX) };
  }
  // The page may have changed something back, or thinks a value is wrong.
  await wait(300);
  if (recipe.attach && wrongFields(form).length > 0) return { reason: 'changed_page' };
  if (!recipe.button()) return { reason: 'changed_page' };
  return 'ready';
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

async function needs(stop: Stop & { questions?: Question[] }, isUnsent: boolean): Promise<void> {
  sign(stop.reason === 'question' ? 'question' : 'yours');
  const mine = turn;
  await say({
    kind: 'apply:needs',
    reason: stop.reason,
    isUnsent,
    ...(stop.detail ? { detail: stop.detail } : {}),
    ...(stop.questions ? { questions: stop.questions } : {}),
  });
  if (mine === turn) await lookOn(null);
}

/** The person has it now. If they send it here themselves, Rolish is told, so it never goes twice. */
async function lookOn(site: RunnerSite | null): Promise<void> {
  isOver = true;
  const mine = turn;
  const recipe = RECIPES[site ?? current];
  for (const end = Date.now() + LOOK_ON; Date.now() < end && mine === turn;) {
    const proof = recipe.confirmed();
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
  const atWork = isResumed || recipe.talk ? 'answering' : 'checking';
  hasPressed = true;
  sign(atWork);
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
    if (waits && !isWaiting) {
      // It is theirs to solve, here, in the page. We only wait, and look for the confirmation.
      isWaiting = true;
      sign('yours');
      const answer = await say({ kind: 'apply:waits', reason: waits });
      if (answer.do === 'watch') end = answer.until;
    }
    if (!waits) {
      if (isWaiting) sign(atWork);
      isWaiting = false;
      const stop = stopSign();
      if (stop?.reason === 'blocked') return needs(stop, true);
      const heard = await talk(recipe, told);
      if (heard?.said === 'needs') return needs(heard, true);
    }
    if (Date.now() > end) {
      sign('unsure');
      await say({ kind: 'apply:silent' });
      return;
    }
    await wait(400);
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

async function work(told: Told): Promise<void> {
  if (told.do === 'theirs') {
    current = told.site;
    return lookOn(told.site);
  }
  if (told.do === 'watch') {
    current = told.site;
    return watch(RECIPES[told.site], told);
  }
  if (told.do !== 'fill' || !isOnSite(told.site, location.href)) return;
  current = told.site;
  const recipe = RECIPES[told.site];
  sign('filling');
  const filled = await fill(recipe, told);
  if (filled === 'already') {
    sign('sent');
    await say({ kind: 'apply:confirmed', proof: 'The site says you have already applied' });
    return;
  }
  if (filled !== 'ready') return needs(filled, true);
  if (isHalt()) throw new Halted();
  sign('sending');
  const next = await say({ kind: 'apply:ready' });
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
  const { site, fields, answers } = told;
  await watch(recipe, { do: 'watch', site, until: next.until, fields, answers, isResumed: false });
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
