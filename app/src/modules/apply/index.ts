/**
 * "Ready to apply": the open jobs that suit a person, from every job site they use, each with a
 * resume and answers. What the person has read and approved goes in line, and the runner in their
 * own browser sends it where docs/plans/apply-agent.md allows. Everywhere else they open the job
 * and send it themself. The server signs in nowhere and holds no password or cookie of a site.
 * Other modules import from here only.
 */
import { getYearsChoice } from '@/modules/profile';
import { sqlPool } from '@/lib/db/tx';
import { getRole } from '@/modules/roles';
import { loadAllReady, loadApplySettings, loadSites } from './queries';
import { loadProfileResume } from './profile-queries';
import { listSavedAnswers } from './queue';
import { loadChoices, loadTasks } from './task-queries';
import { storedResumeSchema, type Change } from './types';

export {
  getAnswersForm,
  getYearsToAsk,
  listFormAnswers,
  saveAnswersForm,
  type AnswersForm,
} from './answers';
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
export { getAlertMail, readDueInboxes, setAlertMail, type AlertMailView } from './inbox';
export { SITE_MAIL_EVERY_MS, SITE_MAIL_JOB } from './job-kinds';
export { isBareText } from './bare';
export { removeSite, saveSite } from './linked';
export { getApplyPulse, getReadyList, type ReadyList, type SiteCounts } from './list';
export {
  drawReady,
  getJobToApply,
  getReady,
  getRunsLeft,
  listAskedOf,
  makeNote,
  makeReadyFile,
  noteNotApplied,
  noteOpened,
  prepareJob,
  saveWords,
} from './prepare';
export {
  askTrial,
  endTrial,
  getNaukriResume,
  listLeftOut,
  makeJobFile,
  makeUsualFile,
  saveNaukriResume,
  saveUsualFile,
  settleRestore,
  type NaukriResumeView,
} from './profile-resume';
export {
  allowSite,
  answerTask,
  approveJobs,
  forbidSite,
  getRestoreFile,
  getTaskProfileResume,
  getTaskResume,
  leaseNext,
  listChoices,
  listForRunner,
  listSavedAnswers,
  listTasks,
  removeSavedAnswer,
  reportRestore,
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
  const [ready, sites, answers, tasks, choices, settings, naukri, years] = await Promise.all([
    loadAllReady(userId),
    loadSites(userId),
    listSavedAnswers(userId),
    loadTasks(userId),
    loadChoices(sqlPool(), userId),
    loadApplySettings(userId),
    loadProfileResume(sqlPool(), userId),
    getYearsChoice(userId),
  ]);
  const names = new Map<number, { job: string; company: string }>();
  for (const roleId of new Set([...ready, ...tasks].map((one) => one.roleId))) {
    const role = await getRole(roleId, userId);
    names.set(roleId, { job: role?.title ?? '', company: role?.companyName ?? '' });
  }
  return {
    jobSites: sites,
    readsJobEmailsInGmailSince: settings.mailOnAt,
    answersKeptForForms: {
      workPermission: settings.workPermission,
      relocation: settings.relocation,
    },
    answersToForms: answers,
    applyForMeOn: choices,
    yearsOfWorkOnForms: years,
    resumeOnNaukri: {
      beforeEachApplication: naukri.mode,
      chosenAt: naukri.chosenAt,
      usualResume: naukri.usualKind,
      usualFile: naukri.usualName,
      aJobResumeIsThereSince: naukri.jobSince,
      usualOnePutBackAt: naukri.putBackAt,
    },
    applicationsSentForMe: tasks.map((task) => ({
      ...names.get(task.roleId),
      site: task.site,
      sentOn: task.appliedOn ?? task.site,
      state: task.state,
      answers: task.answers,
      confirmedBy: task.confirmedBy,
      whatTheSiteSaid: task.proof,
      finishedAt: task.finishedAt,
    })),
    readyApplications: ready.map((row) => {
      const stored = storedResumeSchema.safeParse(row.stored);
      return {
        ...names.get(row.roleId),
        whyThisRole: row.why,
        coverNote: row.note,
        resume: stored.success ? stored.data.resume : null,
        changes: stored.success ? stored.data.changes : ([] as Change[]),
      };
    }),
  };
}
