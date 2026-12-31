'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import {
  addPost,
  allowSite,
  answerTask,
  approveJobs,
  askTrial,
  confirmReceipt,
  endTrial,
  forbidSite,
  keepMailJobs,
  listOwnSites,
  makeNote,
  noteNotApplied,
  noteOpened,
  prepareJob,
  readPastedMail,
  removeSavedAnswer,
  removeSite,
  saveAnswersForm,
  saveNaukriResume,
  saveSite,
  saveWords,
  setAlertMail,
  sayApplied,
  settleRestore,
  settleUnconfirmed,
  stopTask,
  takeReceipt,
  undoReceipt,
  type Kept,
} from '@/modules/apply';
import type { MailRead } from '@/modules/apply/mail/read';
import { saveFormYears } from '@/modules/profile';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Server actions of "Ready to apply". The session decides whose jobs these are; what the browser
 * sends is checked in the module.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound('That job was not found.');
  return id.data;
}
/** Every screen under it shows the same jobs. */
const refresh = () => revalidatePath('/ready', 'layout');

/** One job. Several are asked for one after the other, so each can be counted on the screen. */
export async function prepareJobAction(
  roleId: unknown,
): Promise<ActionResult<{ madeBy: 'ai' | 'own' }>> {
  return asCandidate('apply.prepare_failed', async (user) => {
    const made = await prepareJob(user.id, idOf(roleId));
    refresh();
    return made;
  });
}

/** Whether Rolish may look for job sites' emails in their Gmail. */
export async function setAlertMailAction(isOn: unknown): Promise<ActionResult> {
  return asCandidate('apply.alert_mail_failed', async (user) => {
    await setAlertMail(user.id, isOn === true);
    refresh();
    return {};
  });
}

export async function saveWordsAction(roleId: unknown, words: unknown): Promise<ActionResult> {
  return asCandidate('apply.save_words_failed', async (user) => {
    await saveWords(user.id, idOf(roleId), words);
    refresh();
    return {};
  });
}

export async function makeNoteAction(roleId: unknown): Promise<ActionResult<{ note: string }>> {
  return asCandidate('apply.note_failed', async (user) => {
    const made = await makeNote(user.id, idOf(roleId));
    refresh();
    return made;
  });
}

export async function noteOpenedAction(roleId: unknown): Promise<ActionResult> {
  return asCandidate('apply.open_failed', async (user) => {
    await noteOpened(user.id, idOf(roleId));
    return {};
  });
}

/** "Did you apply?" */
export async function sayAppliedAction(
  roleId: unknown,
  hasApplied: unknown,
): Promise<ActionResult<{ pitchId: number | null }>> {
  return asCandidate('apply.say_applied_failed', async (user) => {
    const id = idOf(roleId);
    if (hasApplied !== true) {
      await noteNotApplied(user.id, id);
      refresh();
      return { pitchId: null };
    }
    const { pitchId } = await sayApplied(user.id, id);
    refresh();
    revalidatePath('/tracker');
    return { pitchId };
  });
}

/** "Apply for me": these jobs, with the words that were on the screen. */
export async function approveJobsAction(
  input: unknown,
): Promise<ActionResult<{ approved: number }>> {
  return asCandidate('apply.approve_failed', async (user) => {
    const done = await approveJobs(user.id, input);
    refresh();
    return done;
  });
}

export async function allowSiteAction(input: unknown): Promise<ActionResult> {
  return asCandidate('apply.allow_site_failed', async (user) => {
    const { group } = await allowSite(user.id, input);
    // Where Rolish applies for them they are at home, so the site is one of theirs.
    if (group !== 'company' && !(await listOwnSites(user.id)).includes(group)) {
      await saveSite(user.id, { site: group });
    }
    refresh();
    return {};
  });
}

/** Which resume Naukri sends, and which one goes back on their profile. */
export async function saveNaukriResumeAction(input: unknown): Promise<ActionResult> {
  return asCandidate('apply.naukri_resume_failed', async (user) => {
    await saveNaukriResume(user.id, input);
    refresh();
    return {};
  });
}

/** One update of their Naukri resume alone, with no application. */
export async function askTrialAction(): Promise<ActionResult> {
  return asCandidate('apply.trial_failed', async (user) => {
    await askTrial(user.id);
    refresh();
    return {};
  });
}
export async function endTrialAction(): Promise<ActionResult> {
  return asCandidate('apply.end_trial_failed', async (user) => {
    await endTrial(user.id);
    refresh();
    return {};
  });
}

/** Their usual one is there again, or Rolish may try once more. */
export async function settleRestoreAction(isDone: unknown): Promise<ActionResult> {
  return asCandidate('apply.settle_restore_failed', async (user) => {
    await settleRestore(user.id, isDone === true);
    refresh();
    return {};
  });
}

export async function forbidSiteAction(group: unknown): Promise<ActionResult> {
  return asCandidate('apply.forbid_site_failed', async (user) => {
    await forbidSite(user.id, group);
    refresh();
    return {};
  });
}

export async function stopTaskAction(id: unknown): Promise<ActionResult> {
  return asCandidate('apply.stop_failed', async (user) => {
    await stopTask(user.id, idOf(id));
    refresh();
    return {};
  });
}

export async function answerTaskAction(id: unknown, input: unknown): Promise<ActionResult> {
  return asCandidate('apply.answer_failed', async (user) => {
    await answerTask(user.id, idOf(id), input);
    refresh();
    return {};
  });
}

/** "Did it go through?" */
export async function settleTaskAction(id: unknown, hasGone: unknown): Promise<ActionResult> {
  return asCandidate('apply.settle_failed', async (user) => {
    await settleUnconfirmed(user.id, idOf(id), hasGone === true);
    refresh();
    return {};
  });
}

export async function saveAnswersAction(input: unknown): Promise<ActionResult> {
  return asCandidate('apply.save_answers_failed', async (user) => {
    await saveAnswersForm(user.id, input);
    refresh();
    return {};
  });
}

/** Which years of work forms get: what they wrote, or what their dates add up to. */
export async function saveYearsAction(choice: unknown): Promise<ActionResult> {
  return asCandidate('apply.save_years_failed', async (user) => {
    await saveFormYears(user.id, choice);
    refresh();
    return {};
  });
}

export async function removeAnswerAction(question: unknown): Promise<ActionResult> {
  return asCandidate('apply.remove_answer_failed', async (user) => {
    await removeSavedAnswer(user.id, typeof question === 'string' ? question.slice(0, 500) : '');
    refresh();
    return {};
  });
}

export async function saveSiteAction(input: unknown): Promise<ActionResult<{ site: string }>> {
  return asCandidate('apply.save_site_failed', async (user) => {
    const saved = await saveSite(user.id, input);
    refresh();
    return saved;
  });
}

export async function removeSiteAction(site: unknown): Promise<ActionResult> {
  return asCandidate('apply.remove_site_failed', async (user) => {
    await removeSite(user.id, site);
    refresh();
    return {};
  });
}

/** Read the text of an email that a job site sent. Nothing is kept: the person looks first. */
export async function readMailAction(input: unknown): Promise<ActionResult<{ read: MailRead }>> {
  return asCandidate('apply.read_mail_failed', async () => ({ read: readPastedMail(input) }));
}

export async function keepMailJobsAction(input: unknown): Promise<ActionResult<Kept>> {
  return asCandidate('apply.keep_mail_failed', async (user) => {
    const kept = await keepMailJobs(user.id, input);
    refresh();
    revalidatePath('/matches');
    return kept;
  });
}

export async function takeReceiptAction(
  input: unknown,
): Promise<ActionResult<{ roleId: number; isNew: boolean }>> {
  return asCandidate('apply.receipt_failed', async (user) => {
    const { roleId, isNew } = await takeReceipt(user.id, input);
    refresh();
    revalidatePath('/tracker');
    return { roleId, isNew };
  });
}

/** What a site's email said about one job: right, or taken back. */
export async function settleReceiptAction(
  roleId: unknown,
  isRight: unknown,
): Promise<ActionResult> {
  return asCandidate('apply.settle_receipt_failed', async (user) => {
    const id = idOf(roleId);
    await (isRight === true ? confirmReceipt(user.id, id) : undoReceipt(user.id, id));
    refresh();
    revalidatePath('/tracker');
    return {};
  });
}

export async function addPostAction(
  roleId: unknown,
  text: unknown,
): Promise<ActionResult<{ roleId: number }>> {
  return asCandidate('apply.add_post_failed', async (user) => {
    const added = await addPost(user.id, idOf(roleId), text);
    refresh();
    return added;
  });
}
