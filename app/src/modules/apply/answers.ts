import { z } from 'zod';
import { shortRupees } from '@/lib/rupees';
import { readInput, typedText } from '@/lib/typed-text';
import { getAnswers } from '@/modules/panel';
import {
  getConfirmedProfile,
  getExpectedPay,
  getFormYears,
  getOwnPay,
  getPreferences,
  saveFormFacts,
} from '@/modules/profile';
import { fileNameFor } from '@/modules/resumes';
import { loadApplySettings, putAnswers } from './queries';
import type { FormAnswer } from './types';

/**
 * What application forms ask everybody, kept once. Current pay and notice period stay where the
 * rest of the app keeps them. Expected pay is what the person wrote for forms: it is never filled
 * in from the least they accept, which is theirs alone.
 */

export interface AnswersForm {
  noticePeriodDays: number | null;
  currentPayInr: number | null;
  expectedPayInr: number | null;
  workPermission: string;
  relocation: string;
}

export async function getAnswersForm(userId: number): Promise<AnswersForm> {
  const [preferences, pay, expectedPayInr, settings] = await Promise.all([
    getPreferences(userId),
    getOwnPay(userId),
    getExpectedPay(userId),
    loadApplySettings(userId),
  ]);
  return {
    noticePeriodDays: preferences.noticePeriodDays,
    currentPayInr: pay.currentPayInr,
    expectedPayInr,
    workPermission: settings.workPermission,
    relocation: settings.relocation,
  };
}

/** The two numbers, while their words and their dates differ and they have not said which is right. */
export async function getYearsToAsk(
  userId: number,
): Promise<{ said: number; counted: number } | null> {
  const profile = await getConfirmedProfile(userId);
  const years = profile && (await getFormYears(userId, profile));
  return years?.isAsked ? years.apart : null;
}

const oneLine = (what: string) =>
  typedText(200, what).transform((text) => text.replace(/\s+/g, ' '));
const ownSchema = z.object({
  workPermission: oneLine('the work permission'),
  relocation: oneLine('the answer about moving'),
});

export async function saveAnswersForm(userId: number, input: unknown): Promise<void> {
  const own = readInput(ownSchema, input);
  await saveFormFacts(userId, input);
  await putAnswers(userId, own);
}

/**
 * The same facts by name, for the runner that fills in a form. What the person has not said is
 * left out: the form then asks them, and nobody guesses.
 */
export async function getFormFields(
  userId: number,
): Promise<{ fields: Record<string, string>; name: string }> {
  const [known, form] = await Promise.all([getAnswers(userId, null), getAnswersForm(userId)]);
  const basics = new Map(known.basics.map(({ label, value }) => [label, value]));
  const fullName = basics.get('Full name') ?? '';
  const [firstName = '', ...others] = fullName.split(/\s+/);
  const number = (value: number | null) => (value === null ? undefined : String(value));
  const all: Record<string, string | undefined> = {
    fullName,
    firstName,
    lastName: others.join(' '),
    email: basics.get('Email'),
    phone: basics.get('Phone'),
    city: basics.get('City'),
    currentCompany: basics.get('Current company'),
    currentTitle: basics.get('Current title'),
    totalExperience: basics.get('Total experience'),
    linkedin: basics.get('LinkedIn'),
    github: basics.get('GitHub'),
    website: basics.get('Web resume'),
    noticePeriodDays: number(form.noticePeriodDays),
    currentPayInr: number(form.currentPayInr),
    expectedPayInr: number(form.expectedPayInr),
    workPermission: form.workPermission,
    relocation: form.relocation,
  };
  const fields = Object.fromEntries(
    Object.entries(all).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  return { fields, name: fileNameFor(fullName, 'Resume', 'pdf') };
}

const ORDER = [
  'Full name',
  'Email',
  'Phone',
  'City',
  'Notice period',
  'Current pay a year',
  'Expected pay a year',
  'Total experience',
  'Current company',
  'Current title',
  'Work permission',
  'Willing to move',
];
/** Asked on most forms, so an empty one is shown as something to fill in. */
const ALWAYS = new Set(['Phone', 'Notice period', 'Current pay a year', 'Expected pay a year']);

export async function listFormAnswers(userId: number): Promise<FormAnswer[]> {
  const [known, form] = await Promise.all([getAnswers(userId, null), getAnswersForm(userId)]);
  const yearly = (inr: number | null) => (inr === null ? null : shortRupees(inr));
  const values = new Map<string, string | null>([
    ...known.basics.map(({ label, value }): [string, string] => [label, value]),
    ['Current pay a year', yearly(form.currentPayInr)],
    ['Expected pay a year', yearly(form.expectedPayInr)],
    ['Work permission', form.workPermission || null],
    ['Willing to move', form.relocation || null],
  ]);
  const rest = [...values.keys()].filter((label) => !ORDER.includes(label));
  return [...ORDER, ...rest].flatMap((label) => {
    const value = values.get(label) ?? null;
    return value !== null || ALWAYS.has(label) ? [{ key: label, label, value }] : [];
  });
}
