import type { BadgeTone } from '@/components/ui';
import type { ApplicationSource, ApplicationStage } from './constants';

/** Words for the hiring screens. Dates are shown in India time, whatever the server's zone. */

const day = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});
const dayTime = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kolkata',
});

export const formatDay = (date: Date) => day.format(date);
export const formatDayTime = (date: Date) => dayTime.format(date);

export const STAGE_TONE: Record<ApplicationStage, BadgeTone> = {
  new: 'amber',
  shortlisted: 'indigo',
  interview: 'indigo',
  offer: 'green',
  hired: 'green',
  not_moving_forward: 'neutral',
};

export const SOURCE_TEXT: Record<ApplicationSource, string> = {
  pitch_email: 'Sent as a pitch by email',
  kaam_apply: 'Applied through Rolish',
};

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-IN')} ${count === 1 ? one : many}`;

const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;

const PAY_PER: Record<string, string> = {
  year: ' a year',
  month: ' a month',
  week: ' a week',
  day: ' a day',
  hour: ' an hour',
  project: ' for the project',
};

/** The pay range a company chose to publish with its own role. */
export function publishedPay(
  pay: { min: number | null; max: number | null; interval: string } | null,
): string | null {
  if (!pay) return null;
  const per = PAY_PER[pay.interval] ?? '';
  if (pay.min !== null && pay.max !== null) return `${rupees(pay.min)} to ${rupees(pay.max)}${per}`;
  if (pay.min !== null) return `From ${rupees(pay.min)}${per}`;
  if (pay.max !== null) return `Up to ${rupees(pay.max)}${per}`;
  return null;
}
