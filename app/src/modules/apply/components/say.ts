import type { Need, RunnerSite, TaskState } from '../runner-contract';
import type { ResumeMode } from '../profile-queries';
import { nameOf, pressesOn, type Presses } from '../runner-sites';

/** The few words for where an application stands. */

export const MOVING: readonly TaskState[] = ['approved', 'running', 'submitting'];
export const WAITING: readonly TaskState[] = ['needs_you', 'unconfirmed'];

/** Said before "Apply for me": what is sent, and who presses. */
export function beforeSending(
  sites: RunnerSite[],
  pressedOn: (site: RunnerSite) => boolean,
  naukri: OnNaukri,
) {
  const all = [...new Set(sites)];
  const names = (presses: Presses) =>
    all
      .filter((site) => pressesOn(site) === presses && !pressedOn(site))
      .map(nameOf)
      .join(', ');
  const [first, always, byHand] = [names('after_first'), names('person'), names('by_hand')];
  return [
    ...(sites.includes('naukri') && naukri.mode ? [naukriResume(naukri, sites.length)] : []),
    ...(first ? [`Your first on ${first}: Rolish fills it in, you press send.`] : []),
    ...(always ? [`On ${always}, Rolish fills it in and you press send.`] : []),
    ...(byHand ? [`On ${byHand}, Rolish opens the job. You fill it in and send it.`] : []),
  ];
}
export interface OnNaukri {
  mode: ResumeMode | null;
  jobFileName: string;
}
/** Which resume goes on Naukri, as they chose it. */
export const naukriResume = ({ mode, jobFileName }: OnNaukri, count = 1): string =>
  mode === 'update'
    ? `${count > 1 ? 'Each job’s' : 'This'} resume goes on your Naukri profile as ${jobFileName.replace(/\.pdf$/, '')} with the date and time, until your usual one is back.`
    : 'Naukri sends the resume saved in your Naukri profile, not the one made here.';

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
  by_hand: 'Send it',
  other_site: 'Apply there',
  changed_page: 'Finish it',
  resume_not_updated: 'Resume not updated',
  blocked: 'Site said stop',
};
export const jobs = (count: number) => (count === 1 ? '1 job' : `${count} jobs`);
