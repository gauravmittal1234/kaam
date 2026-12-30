import { inSqlTransaction, type Sql } from '@/lib/db/tx';
import type { AccountKind } from '@/lib/db/schema';

/**
 * What each module does when a person has deleted their account. Every module erases its own
 * records and registers that here, from a file the worker imports, so this module never
 * reaches into another's tables (groups and insiders do not allow it).
 *
 * A step must be safe to run again: it runs once when the account closes, once more later,
 * and again whenever any step failed.
 */

export interface ClosedPerson {
  userId: number;
  kind: AccountKind;
  /** The address they signed in with. Null once its 180 days are over. */
  email: string | null;
  /** When they left. What they are owed is worked out as of then, however late the worker is. */
  closedAt: Date;
  now: Date;
}
export type EraseStep = (person: ClosedPerson) => Promise<void>;

/** In this order: a record goes before the one it points at. */
export const STEP_ORDER = [
  'assistant',
  'reminders',
  'debrief',
  'apply', // resumes made for jobs, before the jobs they name
  'fit', // pages for one job, before the jobs and the pitches they name
  'doors', // before the pitches they are made from
  'interviews', // tells the hiring team that a coming interview is off
  'notetaker',
  'offers',
  'practice', // before the preparations it was practice for
  'prep',
  'interview-rows',
  'growth', // who came by what, before the pitches and applications it points at
  'people', // being found, whom they hid from, and the invitations they got
  'hiring',
  'outreach',
  'pitch',
  'email-rules',
  'picks',
  'job-search',
  'matching',
  'pay',
  'reach', // the jobs they added, once nothing points at them
  'funnel',
  'guide',
  'panel',
  'network',
  'groups',
  'insiders',
  'plans',
  'mailbox',
  'resumes', // the page on the web and its file
  'spoken', // recordings and words that never became a profile
  'profile',
  'waitlist',
  'sign-in',
] as const;
export type StepName = (typeof STEP_ORDER)[number];

const steps = new Map<StepName, EraseStep>();

/** Registering the same step again changes nothing. */
export function registerEraseStep(name: StepName, step: EraseStep): void {
  steps.set(name, step);
}

/** Every step, in order. Throws if one is missing, so that nothing is skipped in silence. */
export function eraseSteps(): [StepName, EraseStep][] {
  return STEP_ORDER.map((name) => {
    const step = steps.get(name);
    if (!step) throw new Error(`No account step is registered for "${name}".`);
    return [name, step];
  });
}

/** Run statements that each take the person's id as $1, all or none. */
export const runForPerson = (userId: number, statements: string[]): Promise<void> =>
  inSqlTransaction((tx) => runIn(tx, userId, statements));

export async function runIn(tx: Sql, userId: number, statements: string[]): Promise<void> {
  for (const statement of statements) await tx.query(statement, [userId]);
}

/** Whether a module still has business with a closed account, so its address must be kept for now. */
export type HoldsAddress = (userId: number) => Promise<boolean>;
const holders = new Map<StepName, HoldsAddress>();

export function registerAddressHold(name: StepName, holds: HoldsAddress): void {
  holders.set(name, holds);
}

export async function isAddressHeld(userId: number): Promise<boolean> {
  for (const holds of holders.values()) if (await holds(userId)) return true;
  return false;
}
