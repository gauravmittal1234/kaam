import type { Need, RunnerSite, TaskState } from '../runner-contract';
import { RUNNER } from '../runner-sites';

/** The few words for where an application stands. */

export const MOVING: readonly TaskState[] = ['approved', 'running', 'submitting'];
export const WAITING: readonly TaskState[] = ['needs_you', 'unconfirmed'];

export const placeName = (site: RunnerSite) =>
  site === 'naukri' ? RUNNER.naukri.name : 'the company’s page';

export function stateWord(task: { state: TaskState; reason: Need | null }): string {
  switch (task.state) {
    case 'approved':
      return 'In line';
    case 'running':
      return 'Filling in';
    case 'submitting':
      return 'Sending';
    case 'applied':
      return 'Applied';
    case 'unconfirmed':
      return 'Could not confirm';
    case 'stopped':
      return 'Stopped';
    case 'needs_you':
      return NEED[task.reason ?? 'changed_page'];
  }
}
/** The one thing that is missing. */
export const NEED: Record<Need, string> = {
  sign_in: 'Sign in',
  captcha: 'Do the check',
  question: 'Answer',
  changed_page: 'Finish it',
  blocked: 'Site said stop',
};
export const jobs = (count: number) => (count === 1 ? '1 job' : `${count} jobs`);
