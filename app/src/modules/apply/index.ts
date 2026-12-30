/**
 * "Ready to apply": the open jobs that suit a person, from every job site they use, each with a
 * resume and answers. What the person has read and approved goes in line, and the runner in their
 * own browser sends it where docs/plans/apply-agent.md allows. Everywhere else they open the job
 * and send it themself. The server signs in nowhere and holds no password or cookie of a site.
 * Other modules import from here only.
 */
import { sqlPool } from '@/lib/db/tx';
import { loadAllReady, loadSites } from './queries';
import { listSavedAnswers } from './queue';
import { loadChoices, loadTasks } from './task-queries';
import { storedResumeSchema, type Change } from './types';

export { getAnswersForm, listFormAnswers, saveAnswersForm, type AnswersForm } from './answers';
export { getApplyLink, sayApplied } from './applied';
export {
  addPost,
  confirmReceipt,
  keepMailJobs,
  readPastedMail,
  takeReceipt,
  undoReceipt,
  type Kept,
} from './finds';
export { isBareText } from './bare';
export { removeSite, saveSite } from './linked';
export { getApplyPulse, getReadyList, type ReadyList, type SiteCounts } from './list';
export {
  drawReady,
  getJobToApply,
  getReady,
  getRunsLeft,
  makeNote,
  makeReadyFile,
  noteNotApplied,
  noteOpened,
  prepareJob,
  saveWords,
} from './prepare';
export {
  allowSite,
  answerTask,
  approveJobs,
  forbidSite,
  getTaskResume,
  leaseNext,
  listChoices,
  listSavedAnswers,
  listTasks,
  removeSavedAnswer,
  reportTask,
  settleUnconfirmed,
  stopTask,
  type SendingChoice,
  type TaskView,
} from './queue';
export type { FormAnswer, ReadyApplication, ReadyRow } from './types';

/** The keys of the job sites they said they use. */
export const listOwnSites = async (userId: number) =>
  (await loadSites(userId)).map(({ site }) => site);

/** For the copy of their data that a person can download. */
export async function getApplyCopy(userId: number) {
  const [ready, sites, answers, tasks, choices] = await Promise.all([
    loadAllReady(userId),
    loadSites(userId),
    listSavedAnswers(userId),
    loadTasks(userId),
    loadChoices(sqlPool(), userId),
  ]);
  return {
    jobSites: sites,
    answersToForms: answers,
    applyForMeOn: choices,
    applicationsSentForMe: tasks.map(({ roleId, site, state, answers, proof, finishedAt }) => ({
      ...{ roleId, site, state, answers, whatTheSiteSaid: proof, finishedAt },
    })),
    readyApplications: ready.map((row) => {
      const stored = storedResumeSchema.safeParse(row.stored);
      return {
        roleId: row.roleId,
        whyThisRole: row.why,
        coverNote: row.note,
        resume: stored.success ? stored.data.resume : null,
        changes: stored.success ? stored.data.changes : ([] as Change[]),
      };
    }),
  };
}
