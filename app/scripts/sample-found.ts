import { getPool } from '@/lib/db';
import { postRole, type HiringActor } from '@/modules/hiring';
import {
  answerInvitation,
  findPeople,
  invitePerson,
  listOwnInvitations,
  sendInvitedMessage,
  sendTeamMessage,
  setFinding,
  setNoticeShown,
} from '@/modules/people';
import { savePreferences, saveProfile } from '@/modules/profile';
import { PITCH_PREFERENCES, PITCH_PROFILE } from '@/test/pitch';

/** Made-up people who chose to be found, a role that asks questions, and invitations. */

const DAY = 24 * 60 * 60_000;

export const postRoleWithQuestions = (actor: HiringActor) =>
  postRole(actor, {
    title: 'Senior Product Manager, Payouts',
    workMode: 'hybrid',
    location: 'Bengaluru',
    description:
      'Own how small shops get their money. Today a payout lands the next morning; you decide what it takes to make it the same hour, with two engineers, a designer and the risk team.',
    skills: ['Payments', 'SQL', 'User research', 'Risk and fraud'],
    experienceMinYears: 5,
    experienceMaxYears: 10,
    payMinInr: 3_800_000,
    payMaxInr: 5_200_000,
    applyMethod: 'kaam',
    applyLink: null,
    questions: [
      {
        kind: 'choice',
        prompt: 'How soon could you join?',
        options: ['Within 30 days', 'In 31 to 60 days', 'Later than 60 days'],
        isRequired: true,
      },
      { kind: 'yes_no', prompt: 'Have you worked with payments before?', isRequired: true },
      { kind: 'number', prompt: 'How many people were on your last team?', isRequired: false },
      {
        kind: 'text',
        prompt: 'What is one thing you would change about how shops get paid?',
        isRequired: true,
      },
    ],
  });

interface Job {
  title: string;
  company: string;
  location: string;
  startYear: number;
  startMonth: number;
  endYear?: number;
  endMonth?: number;
  isCurrent: boolean;
  highlights: { text: string }[];
}
const job = (title: string, company: string, from: number, to: number | null): Job => ({
  location: 'India',
  highlights: [{ text: `Worked as ${title}.` }],
  title,
  company,
  startYear: from,
  startMonth: 4,
  ...(to === null ? {} : { endYear: to, endMonth: 3 }),
  isCurrent: to === null,
});

interface Found {
  name: string;
  city: string;
  jobs: Job[];
  skills: string[];
  notice: number | null;
  remote?: boolean;
}
const FOUND: Found[] = [
  {
    name: 'Nila Example',
    city: 'Bengaluru',
    notice: 30,
    jobs: [
      job('Senior Product Manager', 'Paperboat Example', 2023, null),
      job('Product Manager', 'Kite Placeholder', 2020, 2023),
      job('Business Analyst', 'Marigold Example', 2018, 2020),
    ],
    skills: ['Payments', 'SQL', 'User research', 'Roadmaps', 'A/B testing'],
  },
  {
    name: 'Farid Sample',
    city: 'Pune',
    notice: null,
    remote: true,
    jobs: [
      job('Product Manager', 'Harbour Example', 2022, null),
      job('Associate Product Manager', 'Willow Placeholder', 2020, 2022),
    ],
    skills: ['Payments', 'Risk and fraud', 'Analytics', 'Stakeholder management'],
  },
  {
    name: 'Meher Placeholder',
    city: 'Mumbai',
    notice: 60,
    jobs: [
      job('Group Product Manager', 'Quill Example', 2021, null),
      job('Senior Product Manager', 'Orchard Example', 2017, 2021),
      job('Product Manager', 'Fern Placeholder', 2015, 2017),
    ],
    skills: ['Payments', 'SQL', 'Team leadership', 'Pricing'],
  },
  {
    name: 'Joy Sample',
    city: 'Hyderabad',
    notice: 0,
    remote: true,
    jobs: [job('Product Manager', 'Cobalt Example', 2022, null)],
    skills: ['SQL', 'User research', 'Figma'],
  },
  {
    name: 'Imran Example',
    city: 'Bengaluru',
    notice: 90,
    jobs: [
      job('Senior Product Manager', 'Tulsi Example', 2022, null),
      job('Product Manager', 'Reed Placeholder', 2019, 2022),
    ],
    skills: ['Lending', 'SQL', 'Roadmaps'],
  },
  {
    name: 'Sana Placeholder',
    city: 'Chennai',
    notice: null,
    jobs: [
      job('Lead Product Manager', 'Basalt Example', 2021, null),
      job('Product Manager', 'Clover Example', 2017, 2021),
    ],
    skills: ['Payments', 'User research', 'Growth'],
  },
];
/** Three more, who have an invitation already and so are not in the search. */
const INVITED: (Found & { answer: 'yes' | 'no' | null; note: string })[] = [
  {
    ...(FOUND[0] as Found),
    name: 'Vikram Example',
    answer: 'yes',
    note: 'We are asking you because you have run payments before. You would own payouts from the first sale to the bank account.',
  },
  {
    ...(FOUND[1] as Found),
    name: 'Lata Sample',
    answer: null,
    note: 'You would decide how a shop gets its money the same hour. We are asking because you know risk as well as payments.',
  },
  {
    ...(FOUND[2] as Found),
    name: 'Peter Placeholder',
    answer: 'no',
    note: 'We need somebody who has led a payments team before, and your profile says you have. Could we talk for 20 minutes?',
  },
];

async function addFound(person: Found): Promise<number> {
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO users (email, kind, display_name) VALUES ($1, 'candidate', $2) RETURNING id`,
    [`${person.name.toLowerCase().replace(/\W+/g, '.')}@candidates.example`, person.name],
  );
  const id = rows[0]!.id;
  await saveProfile(
    id,
    {
      ...PITCH_PROFILE,
      fullName: person.name,
      headline: person.jobs[0]!.title,
      location: person.city,
      experience: person.jobs,
      skills: person.skills.map((name) => ({ name })),
    },
    {},
  );
  await savePreferences(id, {
    ...PITCH_PREFERENCES,
    locations: [person.city, 'Bengaluru'],
    noticePeriodDays: person.notice ?? 45,
    isOpenToRemote: person.remote === true,
  });
  await setNoticeShown(id, person.notice !== null);
  await setFinding(id, true);
  return id;
}

export async function addFoundPeople(actor: HiringActor, roleId: number, start: number) {
  for (const [index, person] of INVITED.entries()) {
    const userId = await addFound(person);
    // The only one who can be found so far, so there is no doubt who is asked.
    const { people } = await findPeople(actor, roleId, {});
    const sentAt = { now: new Date(start - (3 - index) * DAY) };
    await invitePerson(actor, { roleId, key: people[0]?.key, note: person.note }, sentAt);
    const [own] = await listOwnInvitations(userId);
    if (!own || !person.answer) continue;
    await answerInvitation(userId, own.invitationId, person.answer, {
      now: new Date(sentAt.now.getTime() + 0.3 * DAY),
    });
    if (person.answer === 'yes') {
      await sendTeamMessage(
        actor,
        own.invitationId,
        'Thank you. Would Thursday at 11 or Friday at 4 suit you for a first talk?',
        { now: new Date(sentAt.now.getTime() + 0.6 * DAY) },
      );
      await sendInvitedMessage(
        userId,
        own.invitationId,
        'Thursday at 11 works. Who will I be speaking with?',
        { now: new Date(sentAt.now.getTime() + 0.9 * DAY) },
      );
    }
  }
  for (const person of FOUND) await addFound(person);
}
