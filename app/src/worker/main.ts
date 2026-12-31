import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { closeDb } from '@/lib/db';
import { registeredHandlers, runWorker } from '@/lib/jobs/worker';
import { JOB_BOARD_IDS } from '@/lib/job-boards';
import { getLogger } from '@/lib/logger';
import { checkStartup } from '@/lib/startup';
import { getConfig } from '@/lib/config';
import { enqueueUnique } from '@/lib/jobs/queue';
import { ACCOUNT_UPKEEP_JOB } from '@/modules/account-deletion';
import { SITE_MAIL_EVERY_MS, SITE_MAIL_JOB } from '@/modules/apply';
import { COMPANY_LOGO_JOB, COMPANY_LOGOS_SWEEP_JOB } from '@/modules/companies';
import { GROUPS_DIGEST_JOB, GROUPS_UPKEEP_JOB } from '@/modules/groups';
import { GROWTH_SWEEP_JOB } from '@/modules/growth';
import { HIRING_ALERTS_EVERY_MS, HIRING_ALERTS_JOB, HIRING_INTAKE_JOB } from '@/modules/hiring';
import { INSIDER_UPKEEP_JOB } from '@/modules/insiders';
import { INTERVIEW_UPKEEP_JOB } from '@/modules/interviews';
import { HIRING_REPORT_JOB } from '@/modules/job-pages';
import { JOB_MAIL_JOB, READ_POSTINGS_JOB } from '@/modules/job-search';
import { NOTETAKER_UPKEEP_JOB } from '@/modules/notetaker';
import { PANEL_UPKEEP_EVERY_MS, PANEL_UPKEEP_JOB } from '@/modules/panel';
import { OUTREACH_TICK_JOB } from '@/modules/outreach';
import { MORNING_PICKS_JOB } from '@/modules/picks';
import { PEOPLE_UPKEEP_JOB } from '@/modules/pitch';
import { PLANS_UPKEEP_JOB } from '@/modules/plans';
import { PREP_RESEARCH_JOB, PREP_WRITE_JOB } from '@/modules/prep';
import { DEBRIEF_REMIND_JOB } from '@/modules/debrief';
import { REMINDERS_JOB } from '@/modules/reminders';
import {
  ROLES_CHANGED_JOB,
  ROUND_DONE_JOB,
  SCHEDULE_SYNC_JOB,
  SYNC_COMPANY_JOB,
  syncJobFor,
} from '@/modules/roles';
import { ensureSyncScheduled } from '@/modules/roles/jobs';
import { SPOKEN_UPKEEP_JOB, SPOKEN_WRITE_JOB, UPKEEP_EVERY_MS } from '@/modules/spoken';
import { STAFF_ALERTS_JOB } from '@/modules/staff';
import { WAITLIST_UPKEEP_JOB } from '@/modules/waitlist';
import { missingEnvironmentProblem } from './env';
import './handlers';

const GROUPS_DIGEST_EVERY_MS = 60 * 60 * 1000;
const GROUPS_UPKEEP_EVERY_MS = 6 * 60 * 60 * 1000;
const INSIDERS_EVERY_MS = 60 * 1000;
const STAFF_ALERTS_EVERY_MS = 60 * 1000;
const WAITLIST_UPKEEP_EVERY_MS = 60 * 60 * 1000;
const ACCOUNT_UPKEEP_EVERY_MS = 60 * 60 * 1000;
const PEOPLE_UPKEEP_EVERY_MS = 6 * 60 * 60 * 1000;
const MORNING_PICKS_EVERY_MS = 5 * 60 * 1000;
const JOB_SEARCH_EVERY_MS = 5 * 60 * 1000;
const REMINDERS_EVERY_MS = 5 * 60 * 1000;
const HIRING_REPORT_EVERY_MS = 60 * 60 * 1000;
const LOGOS_SWEEP_EVERY_MS = 24 * 60 * 60 * 1000;
const NOTETAKER_EVERY_MS = 10 * 60 * 1000;

/** Entry point for `npm run worker`. Stops cleanly on Ctrl-C or SIGTERM. */
async function main(): Promise<void> {
  const problem = missingEnvironmentProblem(process.env);
  if (problem) {
    process.stderr.write(`${problem}\n`);
    process.exit(1);
  }
  checkStartup();
  const workerId = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
  const logger = getLogger().child({ worker: workerId });
  const controller = new AbortController();
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => controller.abort());
  }
  // The recurring look for due follow-ups and new replies. A timer here, not a job that
  // books its own next run: a cleared queue or a failed run cannot stop it for good.
  const tick = () => {
    enqueueUnique(OUTREACH_TICK_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('outreach.tick_not_queued', { err: error }),
    );
  };
  const mailOn = getConfig().adapters.mail !== 'off';
  const timer = mailOn ? setInterval(tick, getConfig().outreachTickSeconds * 1000) : null;
  if (mailOn) tick();
  // The hiring side's look for sent pitches that should appear for a company on Rolish.
  const intake = () => {
    enqueueUnique(HIRING_INTAKE_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('hiring.intake_not_queued', { err: error }),
    );
  };
  const intakeTimer = setInterval(intake, getConfig().outreachTickSeconds * 1000);
  intake();
  // Hiring teams: say by email that applicants or messages are waiting.
  const hiringAlerts = () => {
    enqueueUnique(HIRING_ALERTS_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('hiring.alerts_not_queued', { err: error }),
    );
  };
  const hiringAlertsTimer = setInterval(hiringAlerts, HIRING_ALERTS_EVERY_MS);
  hiringAlerts();
  // Groups: the "new activity" email (hourly look; one a day per person at most), and the
  // upkeep run that blanks removed text after 180 days and repairs ownerless groups.
  const groups = (kind: string) => () => {
    enqueueUnique(kind, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('groups.job_not_queued', { err: error }),
    );
  };
  const digestTimer = setInterval(groups(GROUPS_DIGEST_JOB), GROUPS_DIGEST_EVERY_MS);
  const upkeepTimer = setInterval(groups(GROUPS_UPKEEP_JOB), GROUPS_UPKEEP_EVERY_MS);
  groups(GROUPS_DIGEST_JOB)();
  groups(GROUPS_UPKEEP_JOB)();
  // Insider sessions: end holds, find lost payments, remind, settle and send refunds.
  const insiders = () => {
    enqueueUnique(INSIDER_UPKEEP_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('insiders.upkeep_not_queued', { err: error }),
    );
  };
  const insidersTimer = setInterval(
    insiders,
    Math.min(INSIDERS_EVERY_MS, getConfig().outreachTickSeconds * 1000),
  );
  insiders();
  // Passes: find lost payments, remind, book what is earned and send refunds.
  const plans = () => {
    enqueueUnique(PLANS_UPKEEP_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('plans.upkeep_not_queued', { err: error }),
    );
  };
  const plansTimer = setInterval(
    plans,
    Math.min(INSIDERS_EVERY_MS, getConfig().outreachTickSeconds * 1000),
  );
  plans();
  // Who joined from a pitch, applied from a shared role, or sent a first pitch after an invite.
  const growth = () => {
    enqueueUnique(GROWTH_SWEEP_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('growth.sweep_not_queued', { err: error }),
    );
  };
  const growthTimer = setInterval(growth, getConfig().outreachTickSeconds * 1000);
  growth();
  // Staff alerts: what is new in a queue, and time limits about to run out.
  const alerts = () => {
    enqueueUnique(STAFF_ALERTS_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('staff.alerts_not_queued', { err: error }),
    );
  };
  const alertsTimer = setInterval(
    alerts,
    Math.min(STAFF_ALERTS_EVERY_MS, getConfig().outreachTickSeconds * 1000),
  );
  alerts();
  // The waitlist: delete what the notice promises to delete.
  const waitlist = () => {
    enqueueUnique(WAITLIST_UPKEEP_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('waitlist.upkeep_not_queued', { err: error }),
    );
  };
  const waitlistTimer = setInterval(waitlist, WAITLIST_UPKEEP_EVERY_MS);
  waitlist();
  // The public job pages: count the month's hiring report once, when there is none.
  const report = () => {
    enqueueUnique(HIRING_REPORT_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('job_pages.report_not_queued', { err: error }),
    );
  };
  const reportTimer = getConfig().areJobPagesOn
    ? setInterval(report, HIRING_REPORT_EVERY_MS)
    : null;
  if (reportTimer) report();
  // All jobs: read postings that are new, and send the email about new ones.
  const jobSearch = () => {
    for (const kind of [READ_POSTINGS_JOB, JOB_MAIL_JOB]) {
      enqueueUnique(kind, {}, { maxAttempts: 1 }).catch((error: unknown) =>
        logger.warn('job_search.not_queued', { err: error }),
      );
    }
  };
  const jobSearchTimer = setInterval(jobSearch, JOB_SEARCH_EVERY_MS);
  jobSearch();
  // Interview notes: delete audio on time, close lost recordings, find lost jobs.
  const notetaker = () => {
    enqueueUnique(NOTETAKER_UPKEEP_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('notetaker.upkeep_not_queued', { err: error }),
    );
  };
  const notetakerTimer = setInterval(notetaker, NOTETAKER_EVERY_MS);
  notetaker();
  // Spoken answers: delete sound within the hour and words within the day.
  const spoken = () => {
    enqueueUnique(SPOKEN_UPKEEP_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('spoken.upkeep_not_queued', { err: error }),
    );
  };
  const spokenTimer = setInterval(spoken, UPKEEP_EVERY_MS);
  spoken();
  // The side panel: drop old codes, wrong tries and dead tokens.
  const panel = () => {
    enqueueUnique(PANEL_UPKEEP_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('panel.upkeep_not_queued', { err: error }),
    );
  };
  const panelTimer = setInterval(panel, PANEL_UPKEEP_EVERY_MS);
  panel();
  // The emails of job sites, for people who allowed it. Off for everybody unless it is switched on.
  const siteMail = () => {
    if (!getConfig().isAlertMailEnabled) return;
    enqueueUnique(SITE_MAIL_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('apply.site_mail_not_queued', { err: error }),
    );
  };
  const siteMailTimer = setInterval(siteMail, SITE_MAIL_EVERY_MS);
  siteMail();
  // Interviews: reminders a day and an hour before.
  const interviews = () => {
    enqueueUnique(INTERVIEW_UPKEEP_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('interviews.upkeep_not_queued', { err: error }),
    );
  };
  const interviewsTimer = setInterval(
    interviews,
    Math.min(INSIDERS_EVERY_MS, getConfig().outreachTickSeconds * 1000),
  );
  interviews();
  // Deleted accounts: finish what was not erased, and drop what the law asked to keep in time.
  const accounts = () => {
    enqueueUnique(ACCOUNT_UPKEEP_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('account.upkeep_not_queued', { err: error }),
    );
  };
  const accountsTimer = setInterval(accounts, ACCOUNT_UPKEEP_EVERY_MS);
  accounts();
  // People found at companies: delete them after 90 days unless a pitch uses them.
  const people = () => {
    enqueueUnique(PEOPLE_UPKEEP_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('people.upkeep_not_queued', { err: error }),
    );
  };
  const peopleTimer = setInterval(people, PEOPLE_UPKEEP_EVERY_MS);
  people();
  // Morning picks: from eight in the morning in India on weekdays, for those who asked.
  const picks = () => {
    enqueueUnique(MORNING_PICKS_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('picks.morning_not_queued', { err: error }),
    );
  };
  const picksTimer = setInterval(picks, MORNING_PICKS_EVERY_MS);
  picks();
  // Reminders the candidate set on an application, on the morning of their day.
  const reminders = () => {
    enqueueUnique(REMINDERS_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('reminders.upkeep_not_queued', { err: error }),
    );
    // What was promised for today in an interview, from the candidate's own notes.
    enqueueUnique(DEBRIEF_REMIND_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('debrief.remind_not_queued', { err: error }),
    );
  };
  const remindersTimer = setInterval(reminders, REMINDERS_EVERY_MS);
  reminders();
  // Company logos: look for the ones never looked for, a few a day.
  const logos = () => {
    enqueueUnique(COMPANY_LOGOS_SWEEP_JOB, {}, { maxAttempts: 1 }).catch((error: unknown) =>
      logger.warn('companies.logos_sweep_not_queued', { err: error }),
    );
  };
  const logosTimer = setInterval(logos, LOGOS_SWEEP_EVERY_MS);
  logos();
  try {
    if (await ensureSyncScheduled(getConfig().adapters.jobFeed))
      logger.info('roles.sync_scheduled');
    // Interview preparation takes minutes, so it has lanes of its own: emails and drafts do not
    // wait. Writing up spoken answers shares them: somebody is looking at the screen.
    const all = Object.entries(registeredHandlers());
    const isLong = ([kind]: [string, unknown]) =>
      kind === PREP_RESEARCH_JOB || kind === PREP_WRITE_JOB || kind === SPOKEN_WRITE_JOB;
    // Waits for other people's websites, so a slow one must not hold up emails either.
    const isLogo = ([kind]: [string, unknown]) => kind === COMPANY_LOGO_JOB;
    // Job boards: a lane for each system, so one board at a time is read there and a slow one
    // holds up neither the others nor emails. Starting and ending a round is quick.
    const rounds = [SCHEDULE_SYNC_JOB, ROUND_DONE_JOB, ROLES_CHANGED_JOB, SYNC_COMPANY_JOB];
    const isRound = ([kind]: [string, unknown]) => rounds.includes(kind);
    const isBoard = ([kind]: [string, unknown]) => kind.startsWith(`${SYNC_COMPANY_JOB}.`);
    const lane = (name: string, handlers: typeof all) =>
      runWorker({
        workerId: `${workerId}:${name}`,
        handlers: Object.fromEntries(handlers),
        logger,
        signal: controller.signal,
      });
    await Promise.all([
      lane(
        'main',
        all.filter(
          (entry) => !isLong(entry) && !isLogo(entry) && !isRound(entry) && !isBoard(entry),
        ),
      ),
      lane('logos', all.filter(isLogo)),
      lane('rounds', all.filter(isRound)),
      ...JOB_BOARD_IDS.map((board) =>
        lane(
          `board-${board}`,
          all.filter(([kind]) => kind === syncJobFor(board)),
        ),
      ),
      // Each mostly waits for the AI, so a few people can be served at once.
      ...['prep-1', 'prep-2', 'prep-3'].map((name) => lane(name, all.filter(isLong))),
    ]);
  } finally {
    if (timer) clearInterval(timer);
    clearInterval(intakeTimer);
    clearInterval(picksTimer);
    clearInterval(remindersTimer);
    clearInterval(digestTimer);
    clearInterval(upkeepTimer);
    clearInterval(insidersTimer);
    clearInterval(plansTimer);
    clearInterval(growthTimer);
    clearInterval(alertsTimer);
    clearInterval(hiringAlertsTimer);
    clearInterval(jobSearchTimer);
    clearInterval(waitlistTimer);
    if (reportTimer) clearInterval(reportTimer);
    clearInterval(notetakerTimer);
    clearInterval(spokenTimer);
    clearInterval(panelTimer);
    clearInterval(siteMailTimer);
    clearInterval(interviewsTimer);
    clearInterval(accountsTimer);
    clearInterval(peopleTimer);
    clearInterval(logosTimer);
    await closeDb();
  }
}

main().catch((error: unknown) => {
  getLogger().error('worker.crashed', { err: error });
  process.exitCode = 1;
});
