import { createHash } from 'node:crypto';
import { closeDb, getPool } from '@/lib/db';
import {
  addNote,
  assertVerifiedHiring,
  confirmWorkEmailCode,
  moveStage,
  requestWorkEmailCode,
  saveScorecard,
  setRoleCriteria,
  getRoleCriteria,
  sendCandidateMessage,
  sendHiringMessage,
  type HiringActor,
} from '@/modules/hiring';
import {
  acceptSlot,
  askForOtherTimes,
  listOwnInterviews,
  proposeInterview,
} from '@/modules/interviews';
import { SAMPLE_APPLICATION } from '@/modules/hiring/sample-application';
import { answerOffer, makeOffer } from '@/modules/offers';
import type { Notice } from '@/ports/notify';
import { overridePorts, resetPorts } from '@/ports/registry';
import { addFoundPeople, postRoleWithQuestions } from './sample-found';
import { seedSampleRoles } from './sample-roles';

/**
 * A made-up hiring team with people at every stage, to look at the hiring screens with.
 *
 *   DATABASE_URL=postgres://localhost/<name>_test tsx scripts/sample-hiring.ts
 *
 * Sign in as priya.demo@tidewater.example with a code from /dev/mailbox. Everyone here is
 * fictional. Refuses to run against any database whose name does not end in `_test`, or
 * twice against the same one.
 */

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const START = Date.now();
const ago = (ms: number) => ({ now: new Date(START - ms) });

interface Person {
  name: string;
  headline: string;
  role: 'spm-checkout' | 'gpm-growth-blr' | 'payouts';
  source: 'pitch_email' | 'kaam_apply';
  daysAgo: number;
  /** What they ticked to share. Left out: nothing. */
  shared?: { noticeDays?: number; city?: string; isOpenToMove?: boolean };
  subject: string;
  idea: string;
  noticed: string;
  plan: string[];
  /** What they did, as the resume writes it and as they say it in the case study. */
  did: { resume: string; said: string }[];
  /** What happened after they applied. */
  then: (application: { id: number; userId: number }, actor: HiringActor) => Promise<unknown>;
}

const indiaDay = (at: number) => new Date(at + 5.5 * HOUR).toISOString().slice(0, 10);
const proposal = (days: number, place = 'https://meet.example.test/tidewater') => ({
  slots: [`${indiaDay(START + days * DAY)}T11:00`, `${indiaDay(START + (days + 1) * DAY)}T15:30`],
  durationMinutes: 45,
  format: 'video',
  place,
  attendees: 'Priya Demo, Head of Product',
  note: 'Bring one checkout you like and one you do not.',
});
const OFFER = {
  engagement: 'full_time',
  fixedYearly: 5_200_000,
  variableYearly: null,
  joiningBonus: null,
  esopText: '',
  rate: null,
  ratePeriod: null,
  lengthMonths: null,
  startDate: null,
  answerBy: null,
  note: '',
};

const PEOPLE: Person[] = [
  {
    name: 'Asha Sample',
    headline: 'Senior Product Manager, payments and checkout · Bengaluru',
    role: 'spm-checkout',
    source: 'pitch_email',
    daysAgo: 0.1,
    shared: { noticeDays: 30, city: 'Bengaluru' },
    subject: 'One idea for your checkout',
    idea: 'Let a returning customer pay in one tap',
    noticed: 'Your post says small businesses take payments through this checkout every day.',
    plan: [
      'I would sit with ten shops in the first two weeks and write down each step a repeat customer takes.',
      'I would then test one change: after the second sale, offer the way of paying they used last time.',
      'I would share the numbers with the team every two weeks and stop the test if fewer payments go through.',
    ],
    did: [
      {
        resume: 'Cut checkout drop-off from 31% to 22% in two quarters.',
        said: 'At Lantern Labs I cut checkout drop-off from 31% to 22% in two quarters.',
      },
      {
        resume: 'Ran the pricing test that moved annual plans from 18% to 27% of new sign-ups.',
        said: 'I ran the pricing test that moved annual plans from 18% to 27% of new sign-ups.',
      },
    ],
    then: async () => undefined,
  },
  {
    name: 'Dev Placeholder',
    headline: 'Product Manager, billing',
    role: 'spm-checkout',
    source: 'kaam_apply',
    daysAgo: 1.2,
    subject: 'Why failed payments deserve their own screen',
    idea: 'Give every failed payment a reason and one button to try again',
    noticed: 'A shop owner cannot tell from a declined payment whether to wait or ask for cash.',
    plan: [
      'I would group the decline messages into the few that need a different next step.',
      'I would write one plain sentence for each and put a single retry button under it.',
    ],
    did: [
      {
        resume: 'Rewrote the failed invoice emails and halved the support tickets about them.',
        said: 'I rewrote the failed invoice emails and halved the support tickets about them.',
      },
    ],
    then: async () => undefined,
  },
  {
    name: 'Ishita Example',
    headline: 'Senior Product Manager, merchant tools · Pune',
    role: 'spm-checkout',
    source: 'pitch_email',
    daysAgo: 4,
    shared: { noticeDays: 60, city: 'Pune', isOpenToMove: true },
    subject: 'A smaller first step for new shops',
    idea: 'Let a new shop take its first payment before it finishes the paperwork',
    noticed: 'The job asks for somebody who decides what the team builds next, and why.',
    plan: [
      'I would find out where new shops stop between signing up and the first payment.',
      'I would propose a low limit that a shop can use while its papers are checked.',
      'I would agree the limit with the risk team before anything is built.',
    ],
    did: [
      {
        resume: 'Moved the first sale of a new merchant from nine days after sign-up to three.',
        said: 'I moved the first sale of a new merchant from nine days after sign-up to three.',
      },
    ],
    then: async ({ id }, actor) => {
      await moveStage(actor, id, 'shortlisted', ago(3 * DAY));
      await addNote(actor, id, 'Clear on risk. Ask how the limit was set.', ago(3 * DAY));
      await sendHiringMessage(
        actor,
        id,
        'Thank you, we liked your idea. We will send a few times to talk this week.',
        ago(2 * DAY),
      );
    },
  },
  {
    name: 'Omar Sample',
    headline: 'Product Lead, consumer payments',
    role: 'spm-checkout',
    source: 'pitch_email',
    daysAgo: 6,
    shared: { noticeDays: 0 },
    subject: 'Checkout in one language more',
    idea: 'Show the checkout in the language the shop already speaks to its customers',
    noticed: 'Your roles are based in Bengaluru and your customers are small shops.',
    plan: [
      'I would start with one language and one city, and compare finished payments before and after.',
      'I would have shop owners read every line aloud before it ships.',
    ],
    did: [
      {
        resume: 'Launched the app in four Indian languages with a team of 6.',
        said: 'I launched the app in four Indian languages with a team of 6.',
      },
    ],
    then: async ({ id, userId }, actor) => {
      const { interviewId } = await proposeInterview(actor, id, proposal(2), ago(2 * DAY));
      const [found] = await listOwnInterviews(userId, ago(DAY));
      await acceptSlot(userId, interviewId, found!.slots[0]!.id, ago(DAY));
      await sendHiringMessage(actor, id, 'Looking forward to it. Any questions?', ago(20 * HOUR));
      await sendCandidateMessage(
        userId,
        id,
        'Thank you. Could I bring a short prototype to show, or would you rather only talk?',
        ago(3 * HOUR),
      );
    },
  },
  {
    name: 'Leena Placeholder',
    headline: 'Group Product Manager, growth · Mumbai',
    role: 'gpm-growth-blr',
    source: 'pitch_email',
    daysAgo: 7,
    shared: { noticeDays: 90, city: 'Mumbai', isOpenToMove: true },
    subject: 'Growth that starts with support calls',
    idea: 'Turn the ten most common support calls into the growth roadmap',
    noticed: 'The role works with sales and support on what merchants ask for most.',
    plan: [
      'I would listen to a week of support calls with each product manager on the team.',
      'I would pick the ten requests that also cost sales the most deals.',
    ],
    did: [
      {
        resume: 'Coached four product managers, two of whom now lead teams.',
        said: 'I coached four product managers, two of whom now lead teams.',
      },
    ],
    then: async ({ id, userId }, actor) => {
      const { interviewId } = await proposeInterview(actor, id, proposal(3), ago(2 * DAY));
      await askForOtherTimes(userId, interviewId, 'After 5 pm on any day, please.', ago(5 * HOUR));
    },
  },
  {
    name: 'Rohan Example',
    headline: 'Senior Product Manager, lending',
    role: 'spm-checkout',
    source: 'kaam_apply',
    daysAgo: 12,
    subject: 'Pay later, without surprises',
    idea: 'Show the full cost of paying later before the customer chooses it',
    noticed: 'New ways of paying are part of this role.',
    plan: [
      'I would write the total cost next to the option, in rupees, and test it against today’s screen.',
      'I would watch refunds and complaints as closely as finished payments.',
    ],
    did: [
      {
        resume: 'Brought complaints about hidden fees down from 140 to 35 a month.',
        said: 'I brought complaints about hidden fees down from 140 to 35 a month.',
      },
    ],
    then: async ({ id }, actor) => {
      await makeOffer(actor, id, OFFER, ago(DAY));
      await sendHiringMessage(
        actor,
        id,
        'The offer is on its way to you. Ask me anything about it here.',
        ago(DAY - HOUR),
      );
    },
  },
  {
    name: 'Tara Sample',
    headline: 'Group Product Manager, merchant growth',
    role: 'gpm-growth-blr',
    source: 'pitch_email',
    daysAgo: 20,
    subject: 'Ask merchants to bring one friend',
    idea: 'Reward a shop when the shop next door takes its first payment',
    noticed: 'The team helps small merchants sell more.',
    plan: ['I would try it on one market street before building anything.'],
    did: [
      {
        resume: 'Grew merchant referrals from 5% to 19% of new sign-ups.',
        said: 'I grew merchant referrals from 5% to 19% of new sign-ups.',
      },
    ],
    then: async ({ id, userId }, actor) => {
      const { offerId } = await makeOffer(actor, id, OFFER, ago(2 * DAY));
      await answerOffer(userId, offerId, 'accepted', ago(4 * HOUR));
    },
  },
  {
    name: 'Kiran Placeholder',
    headline: 'Associate Product Manager',
    role: 'spm-checkout',
    source: 'kaam_apply',
    daysAgo: 15,
    subject: 'A checkout for the bus queue',
    idea: 'Make the checkout work with one hand',
    noticed: 'Most small shops sell on a phone.',
    plan: ['I would move every button within reach of a thumb.'],
    did: [
      {
        resume: 'Shipped a new sign-up form used by 12 partner shops.',
        said: 'I shipped a new sign-up form used by 12 partner shops.',
      },
    ],
    then: ({ id }, actor) => moveStage(actor, id, 'not_moving_forward', ago(9 * DAY)),
  },
];

/** The one role that asks questions, with somebody who has answered each way. */
const PAYOUT_PEOPLE: (Person & { answers: [string, string, string, string] })[] = [
  {
    name: 'Rhea Example',
    headline: 'Senior Product Manager, settlements · Bengaluru',
    role: 'payouts',
    source: 'kaam_apply',
    daysAgo: 0.3,
    shared: { noticeDays: 30, city: 'Bengaluru' },
    subject: 'Same-hour payouts, one shop type at a time',
    idea: 'Start same-hour payouts with the shops whose refunds are lowest',
    noticed: 'A payout lands the next morning today, and you want the same hour.',
    plan: [
      'I would group shops by how often a sale is refunded within a day.',
      'I would open same-hour payouts to the group with the fewest refunds, and watch losses weekly.',
    ],
    did: [
      {
        resume: 'Cut settlement errors from 2.1% to 0.4% of payouts in a year.',
        said: 'I cut settlement errors from 2.1% to 0.4% of payouts in a year.',
      },
    ],
    answers: ['Within 30 days', 'yes', '7', 'Tell the shop the exact time its money lands.'],
    then: async () => undefined,
  },
  {
    name: 'Arjun Placeholder',
    headline: 'Product Manager, seller tools · Pune',
    role: 'payouts',
    source: 'kaam_apply',
    daysAgo: 2,
    subject: 'Show the payout before the sale ends',
    idea: 'Print the payout time on every receipt',
    noticed: 'Shops plan their day around when the money comes.',
    plan: ['I would print the payout time on the receipt and count the support calls it saves.'],
    did: [
      {
        resume: 'Built the seller dashboard used by 40 partner shops.',
        said: 'I built the seller dashboard used by 40 partner shops.',
      },
    ],
    answers: ['In 31 to 60 days', 'no', '4', 'Let the shop choose which hour it is paid.'],
    then: async () => undefined,
  },
];

const CRITERIA = ['Finds the real problem', 'Decides with numbers', 'Works well with engineers'];
/** What two colleagues wrote about the same people, on their own. */
const CARDS: Record<string, { mine: [number, string][]; theirs: [number, string][] }> = {
  'Omar Sample': {
    mine: [
      [4, 'Asked who loses when the language is wrong before talking about screens.'],
      [3, 'Compared one city before and after, and said what the test could not show.'],
      [3, 'Had shop owners and engineers in one room each week.'],
    ],
    theirs: [
      [4, 'Went to the shops first.'],
      [2, 'Could not say how many shops were in the test.'],
      [3, 'Spoke warmly of the team and gave them the credit.'],
    ],
  },
  'Ishita Example': {
    mine: [
      [3, 'Knew where new shops stop, and why.'],
      [4, 'Nine days to three, and explained the limit behind it.'],
      [2, 'Little said about how the work was shared.'],
    ],
    theirs: [
      [3, 'Good questions about paperwork.'],
      [4, 'Every claim had a number and a date.'],
      [2, 'We should ask more about this.'],
    ],
  },
};

async function verifiedHiringUser(
  HIRING_EMAIL = 'priya.demo@tidewater.example',
  fullName = 'Priya Demo',
  jobTitle = 'Head of Product',
): Promise<HiringActor> {
  const notices: Notice[] = [];
  overridePorts({ notify: { send: async (notice) => void notices.push(notice) } });
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO users (email, kind) VALUES ($1, 'hiring') RETURNING id`,
    [HIRING_EMAIL],
  );
  const user = {
    id: rows[0]!.id,
    kind: 'hiring' as const,
    isWorkEmailVerified: false,
    companyId: null,
  };
  const longAgo = ago(30 * DAY);
  await requestWorkEmailCode(
    user,
    { fullName, jobTitle, email: HIRING_EMAIL },
    { ip: null, ...longAgo },
  );
  const code = /\b(\d{4}) (\d{4})\b/.exec(notices.at(-1)?.body ?? '');
  await confirmWorkEmailCode(user, `${code?.[1]}${code?.[2]}`, longAgo);
  const { rows: checked } = await getPool().query<{ companyId: number }>(
    'SELECT company_id AS "companyId" FROM users WHERE id = $1',
    [user.id],
  );
  return assertVerifiedHiring({
    ...user,
    isWorkEmailVerified: true,
    companyId: checked[0]!.companyId,
    deletedAt: null,
  } as Parameters<typeof assertVerifiedHiring>[0]);
}

/** The application as if a pitch had been sent: the same columns, made-up words. */
async function apply(
  person: Person,
  companyId: number,
  postedRoleId = 0,
): Promise<{ id: number; userId: number }> {
  const email = `${person.name.toLowerCase().replace(/\W+/g, '.')}@candidates.example`;
  const resume = [
    person.name,
    person.headline,
    '',
    'Experience',
    'Product Manager — Lantern Labs (fictional) · Jan 2022 to now',
    ...person.did.map((item) => `• ${item.resume}`),
    '',
    'Skills',
    'Payments, SQL, User research',
  ].join('\n');
  const letter = [
    'Hello,',
    `${person.noticed} I have one idea for it, and I worked it out in a case study, attached.`,
    'Could we speak for 20 minutes next week?',
    person.name,
  ].join('\n\n');
  // The first is a whole one. The others are as short as they can be and still have every step.
  const caseStudy =
    person === PEOPLE[0]
      ? SAMPLE_APPLICATION.caseStudyBody
      : [
          `## In short\nProblem: ${person.noticed}\nProposal: ${person.plan[0]}`,
          `## The problem\n${person.noticed}`,
          `## Why me\n${person.did.map((item) => `Done before: ${item.said}`).join('\n')}`,
          `## The plan\n${person.plan
            .map(
              (text, index) =>
                `Weeks ${index * 3 + 1} to ${index * 3 + 3}: Step ${index + 1}\nDo: ${text}`,
            )
            .join('\n')}`,
        ].join('\n\n');
  const at = ago(person.daysAgo * DAY).now;
  const { rows } = await getPool().query<{ id: number; userId: number }>(
    `WITH person AS (
       INSERT INTO users (email, kind, display_name) VALUES ($1, 'candidate', $2) RETURNING id
     ), role AS (
       SELECT id, company_id FROM roles WHERE company_id = $3 AND (apply_url LIKE '%' || $4 OR id = $16)
     ), pitch AS (
       INSERT INTO pitches (user_id, role_id, company_id, status, approved_at, approved_hash, sent_at)
       SELECT person.id, role.id, role.company_id, 'approved', $12, $11,
         CASE WHEN $5 = 'pitch_email' THEN $12::timestamptz END
       FROM person, role
       RETURNING id, user_id, role_id, company_id
     ), application AS (
       INSERT INTO applications (role_id, company_id, candidate_user_id, pitch_id, source,
         candidate_name, email_subject, email_body, case_study_title, case_study_body,
         resume_body, content_hash, stage_changed_at, created_at,
         shared_notice_days, shared_city, is_open_to_move)
       SELECT role_id, company_id, user_id, id, $5, $2, $6, $7, $8, $9, $10, $11, $12, $12,
         $13::smallint, $14, $15::boolean
       FROM pitch RETURNING id, candidate_user_id
     ), outreach AS (
       INSERT INTO pitch_outreach (pitch_id, user_id, page_token, is_page_enabled,
         page_candidate_name, page_role_title, page_company_name, page_case_study_body)
       SELECT pitch.id, pitch.user_id, md5($11 || 'a') || md5($11 || 'b'), false, $2, roles.title,
         companies.name, $9
       FROM pitch JOIN roles ON roles.id = pitch.role_id
         JOIN companies ON companies.id = pitch.company_id
       WHERE $5 = 'pitch_email'
     ), event AS (
       INSERT INTO application_events (application_id, kind, occurred_at)
       SELECT id, 'received', $12 FROM application
     )
     SELECT id, candidate_user_id AS "userId" FROM application`,
    [
      email,
      person.name,
      companyId,
      person.role,
      person.source,
      person.subject,
      letter,
      person.idea,
      caseStudy,
      resume,
      createHash('sha256').update(caseStudy).digest('hex'),
      at,
      person.shared?.noticeDays ?? null,
      person.shared?.city ?? null,
      person.shared?.isOpenToMove ?? false,
      postedRoleId,
    ],
  );
  if (!rows[0]) throw new Error(`No sample role for ${person.name}.`);
  return rows[0];
}

async function main(): Promise<void> {
  try {
    const { rows } = await getPool().query<{ name: string }>('SELECT current_database() AS name');
    if (!rows[0]?.name.endsWith('_test')) {
      throw new Error('This script only runs against a database whose name ends in _test.');
    }
    await seedSampleRoles();
    const actor = await verifiedHiringUser();
    const colleague = await verifiedHiringUser(
      'sam.demo@tidewater.example',
      'Sam Demo',
      'Engineer',
    );
    const { rows: checkout } = await getPool().query<{ id: number }>(
      `SELECT id FROM roles WHERE company_id = $1 AND apply_url LIKE '%spm-checkout'`,
      [actor.companyId],
    );
    await setRoleCriteria(
      actor,
      checkout[0]!.id,
      CRITERIA.map((name) => ({ name })),
    );
    const { criteria } = await getRoleCriteria(actor, checkout[0]!.id);
    for (const person of PEOPLE) {
      const application = await apply(person, actor.companyId);
      await person.then(application, actor);
      const cards = CARDS[person.name];
      if (cards) {
        for (const [who, card] of [
          [actor, cards.mine],
          [colleague, cards.theirs],
        ] as const) {
          await saveScorecard(
            who,
            application.id,
            card.map(([score, note], index) => ({
              criterionId: criteria[index]!.id,
              score,
              evidence: note,
            })),
            { isDone: true, ...ago(12 * HOUR) },
          );
        }
      }
      process.stdout.write(`${application.id}  ${person.name}\n`);
    }
    const { roleId } = await postRoleWithQuestions(actor);
    const { rows: asked } = await getPool().query<{ id: number }>(
      'SELECT id FROM role_questions WHERE role_id = $1 ORDER BY position',
      [roleId],
    );
    for (const person of PAYOUT_PEOPLE) {
      const { id } = await apply(person, actor.companyId, roleId);
      for (const [index, answer] of person.answers.entries()) {
        await getPool().query(
          `INSERT INTO application_answers (application_id, role_question_id, answer)
           VALUES ($1, $2, $3)`,
          [id, asked[index]!.id, answer],
        );
      }
    }
    await addFoundPeople(actor, roleId, START);
  } finally {
    resetPorts();
    await closeDb();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'It failed.'}\n`);
  process.exitCode = 1;
});
