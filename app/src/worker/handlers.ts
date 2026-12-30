/**
 * Job handlers are registered here, one import per module that has background work.
 */
import '@/modules/account-deletion/jobs';
import '@/modules/apply/jobs';
import '@/modules/companies/jobs';
import '@/modules/debrief/jobs';
import '@/modules/groups/jobs';
import '@/modules/growth/jobs';
import '@/modules/hiring/jobs';
import '@/modules/insiders/jobs';
import '@/modules/interviews/jobs';
import '@/modules/job-pages/jobs';
import '@/modules/matching/jobs';
import '@/modules/notetaker/jobs';
import '@/modules/outreach/jobs';
import '@/modules/panel/jobs';
import '@/modules/people/jobs';
import '@/modules/picks/jobs';
import '@/modules/pitch/jobs';
import '@/modules/practice/jobs';
import '@/modules/prep/jobs';
import '@/modules/profile/jobs';
import '@/modules/roles/jobs';
import '@/modules/spoken/jobs';
import '@/modules/staff/jobs';
import '@/modules/waitlist/jobs';

// What each module erases when somebody deletes their account.
import '@/modules/apply/account';
import '@/modules/assistant/account';
import '@/modules/debrief/account';
import '@/modules/doors/account';
import '@/modules/fit/account';
import '@/modules/funnel/account';
import '@/modules/groups/account';
import '@/modules/growth/account';
import '@/modules/guide/account';
import '@/modules/hiring/account';
import '@/modules/insiders/account';
import '@/modules/interviews/account';
import '@/modules/mailbox/account';
import '@/modules/matching/account';
import '@/modules/reach/account';
import '@/modules/network/account';
import '@/modules/notetaker/account';
import '@/modules/offers/account';
import '@/modules/outreach/account';
import '@/modules/panel/account';
import '@/modules/people/account';
import '@/modules/pay/account';
import '@/modules/email-rules/account';
import '@/modules/job-search/account';
import '@/modules/job-search/jobs';
import '@/modules/picks/account';
import '@/modules/reminders/account';
import '@/modules/reminders/jobs';
import '@/modules/pitch/account';
import '@/modules/plans/account';
import '@/modules/plans/jobs';
import '@/modules/practice/account';
import '@/modules/prep/account';
import '@/modules/profile/account';
import '@/modules/resumes/account';
import '@/modules/spoken/account';
import '@/modules/waitlist/account';

export {};
