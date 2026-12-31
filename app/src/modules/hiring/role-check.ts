import { MAX_CONTRACT_MONTHS, type Engagement, type PostedPayPeriod } from '@/lib/engagement';
import { isPlainHttpsLink } from '@/lib/web-link';
import { rolePlaceProblem } from '@/modules/roles/role-place';
import type { ApplyMethod, WorkMode } from './constants';
import { payProblem, readPay } from '@/lib/pay-figures';
import { questionProblem, type QuestionInput } from './question-rules';
import { MAX_SKILLS } from './types';

/** A role as it is typed, before anything is sent. */
export interface TypedAnswers {
  title: string;
  engagement: Engagement;
  contractMonths: string;
  workMode: WorkMode;
  location: string;
  /** The other places it can be done in. An empty one is a field nobody filled in. */
  morePlaces: string[];
  description: string;
  skills: string[];
  yearsFrom: string;
  yearsTo: string;
  payPeriod: PostedPayPeriod;
  payCurrency: string;
  payFrom: string;
  payTo: string;
  applyMethod: ApplyMethod;
  applyLink: string;
  questions: QuestionInput[];
}
export type RolePlace =
  | 'title'
  | 'contractMonths'
  | 'location'
  | 'morePlaces'
  | 'yearsFrom'
  | 'yearsTo'
  | 'payFrom'
  | 'payTo'
  | 'description'
  | 'skills'
  | 'applyLink'
  | 'questions';

const MOST_YEARS = 50;
const isWhole = (text: string, from: number, to: number) =>
  /^\d{1,3}$/.test(text) && Number(text) >= from && Number(text) <= to;

/**
 * What still has to be put right, by place and in the order of the page. The server asks the same
 * again: this is only so that each reason stands beside its field.
 */
export function checkRole(typed: TypedAnswers): Partial<Record<RolePlace, string>> {
  const found: Partial<Record<RolePlace, string>> = {};
  if (typed.title.trim().length < 3) found.title = 'Give the role a title of 3 to 200 characters.';
  if (
    typed.engagement === 'contract' &&
    !isWhole(typed.contractMonths.trim(), 1, MAX_CONTRACT_MONTHS)
  ) {
    found.contractMonths = `Say how long the contract is: 1 to ${MAX_CONTRACT_MONTHS} months.`;
  }
  const isRemote = typed.workMode === 'remote';
  const place = rolePlaceProblem(typed.location, isRemote);
  if (place) found.location = place;
  const other = typed.morePlaces
    .flatMap((one) => (one.trim() && rolePlaceProblem(one, isRemote)) || [])
    .at(0);
  if (other) found.morePlaces = other;

  const from = typed.yearsFrom.trim();
  const to = typed.yearsTo.trim();
  const years = `Enter years as a whole number, 0 to ${MOST_YEARS}.`;
  if (from && !isWhole(from, 0, MOST_YEARS)) found.yearsFrom = years;
  if (to && !isWhole(to, 0, MOST_YEARS)) found.yearsTo = years;
  if (from && to && !found.yearsFrom && !found.yearsTo && Number(from) > Number(to)) {
    found.yearsTo = 'The second number of years is less than the first.';
  }

  const low = readPay(typed.payPeriod, typed.payFrom, typed.payCurrency);
  const high = readPay(typed.payPeriod, typed.payTo, typed.payCurrency);
  const lowProblem = payProblem(typed.payPeriod, low, typed.payCurrency);
  const highProblem = payProblem(typed.payPeriod, high, typed.payCurrency);
  if (lowProblem) found.payFrom = lowProblem;
  if (highProblem) found.payTo = highProblem;
  if (!lowProblem && !highProblem && low !== null && high !== null && low > high) {
    found.payTo = 'The second pay figure is less than the first.';
  }

  if (typed.description.trim().length < 30) {
    found.description = 'Describe the role in at least 30 characters.';
  }
  if (typed.skills.length > MAX_SKILLS) found.skills = `List at most ${MAX_SKILLS} skills.`;
  if (typed.applyMethod === 'link' && !isPlainHttpsLink(typed.applyLink.trim())) {
    found.applyLink = typed.applyLink.trim()
      ? 'Enter the full link, starting with https://'
      : 'Add the link candidates should apply through.';
  }
  // Each says under itself what is wrong with it. This only stops the press.
  if (typed.applyMethod === 'kaam') {
    const problem = typed.questions.map(questionProblem).find(Boolean);
    if (problem) found.questions = problem;
  }
  return found;
}
