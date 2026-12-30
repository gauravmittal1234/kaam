import type { Need, RunnerSite, TaskState } from '../runner-contract';
import { isPortal, nameOf } from '../runner-sites';

/** The few words for where an application stands. */

export const MOVING: readonly TaskState[] = ['approved', 'running', 'submitting'];
export const WAITING: readonly TaskState[] = ['needs_you', 'unconfirmed'];

/** Said before "Apply for me": what is sent, who presses, and when it goes. */
export function beforeSending(sites: RunnerSite[], pressedOn: (site: RunnerSite) => boolean) {
  const first = [...new Set(sites)].filter((site) => isPortal(site) && !pressedOn(site));
  return [
    ...(sites.includes('naukri') ? [NAUKRI_RESUME] : []),
    ...(first.length > 0
      ? [
          `Your first on ${first.map(nameOf).join(', ')}: Rolish fills in the form, and you press send.`,
        ]
      : []),
    'It goes when Chrome is next open on your computer.',
  ];
}
export const NAUKRI_RESUME = 'Naukri sends the resume saved in your Naukri profile, not this one.';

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
  code: 'Enter the code',
  question: 'Answer',
  send: 'Press send',
  other_site: 'Apply there',
  changed_page: 'Finish it',
  blocked: 'Site said stop',
};
export const jobs = (count: number) => (count === 1 ? '1 job' : `${count} jobs`);
