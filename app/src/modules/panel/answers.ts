import { shortRupees } from '@/lib/rupees';
import { yearsWorked } from '@/lib/work-years';
import { getMatchForRole, namesSkillUnkept } from '@/modules/matching';
import { getPitch, listPitches } from '@/modules/pitch';
import {
  getConfirmedProfile,
  getFormYears,
  getOwnPay,
  getPreferences,
  type ConfirmedProfile,
} from '@/modules/profile';
import { getResumeSettings, getWebPage } from '@/modules/resumes';
import { getRole } from '@/modules/roles';
import { parseStudy, sectionOf, textOf } from '@/modules/study';
import type { AnswersResponse } from './contract';
import { listJobChoices } from './service';

/**
 * The answers that application forms ask for, from what the person has confirmed, to copy one
 * by one. Nothing is typed into a page. Pay is not in here: it is asked for by itself.
 */

type Jobs = ConfirmedProfile['experience'];
const SKILLS_SHOWN = 24;

const yearsText = (years: number) =>
  years === 0 ? 'Less than 1 year' : years === 1 ? '1 year' : `${years} years`;

const noticeText = (days: number | null) =>
  days === null ? null : days === 0 ? 'Can join at once' : `${days} days`;

/** The jobs whose title or lines name the skill, and the years they add up to. */
function experienceBySkill(profile: ConfirmedProfile, now: Date): AnswersResponse['skills'] {
  return profile.skills.slice(0, SKILLS_SHOWN).map(({ name }) => {
    const jobs: Jobs = profile.experience.filter((job) => {
      const text = [job.title, ...job.highlights.map((line) => line.text)].join('\n');
      return namesSkillUnkept(text, name);
    });
    const years = jobs.length ? yearsWorked(jobs, now) : null;
    return {
      name,
      value: years === null ? '' : yearsText(years),
      where: jobs.length
        ? `At ${[...new Set(jobs.map((job) => job.company))].slice(0, 3).join(', ')}`
        : 'On your profile, but no job of yours names it yet',
    };
  });
}

const sentence = (text: string) => {
  const clean = text.replace(/\s+/g, ' ').trim();
  return /[.!?]$/.test(clean) ? clean : `${clean}.`;
};

/** From their own case study where there is one, and otherwise from their own jobs. */
async function whyThisJob(
  userId: number,
  roleId: number,
  profile: ConfirmedProfile,
): Promise<AnswersResponse['why']> {
  const role = await getRole(roleId, userId);
  if (!role) return null;
  const job = `${role.title}, ${role.companyName}`;
  const pitch = (await listPitches(userId)).find((item) => item.roleId === roleId);
  const body = pitch && (await getPitch(userId, pitch.id))?.documents?.caseStudy.body;
  const study = body ? parseStudy(body) : null;
  const summary = study && sectionOf(study, 'summary');
  const proposal = summary && textOf(summary.lines, 'proposal');
  if (summary && proposal) {
    const problem = textOf(summary.lines, 'problem');
    return {
      ...{ roleId, job, from: 'pitch' as const },
      text: [problem, proposal]
        .filter((line) => line !== null)
        .map(sentence)
        .join(' '),
    };
  }
  const match = await getMatchForRole(userId, roleId);
  const latest = profile.experience[0];
  const line = latest?.highlights[0]?.text;
  if (!match || !latest || !line) return { roleId, job, text: null, from: 'none' };
  return {
    ...{ roleId, job, from: 'profile' as const },
    text: `The ${role.title} role is close to work I have done as ${latest.title} at ${latest.company}: ${sentence(
      `${line.charAt(0).toLowerCase()}${line.slice(1)}`,
    )} I would like to do this kind of work at ${role.companyName}.`,
  };
}

export async function getAnswers(
  userId: number,
  roleId: number | null,
  { now = new Date() }: { now?: Date } = {},
): Promise<AnswersResponse> {
  const [profile, preferences, settings, page, pay, jobs] = await Promise.all([
    getConfirmedProfile(userId),
    getPreferences(userId),
    getResumeSettings(userId),
    getWebPage(userId),
    getOwnPay(userId),
    listJobChoices(userId),
  ]);
  const hasPay = pay.currentPayInr !== null || pay.minimumPayInr !== null;
  if (!profile) {
    return { isReady: false, basics: [], skills: [], why: null, jobs, hasResume: false, hasPay };
  }
  const { years } = await getFormYears(userId, profile, now);
  const latest = profile.experience[0];
  const basics: [string, string | null | undefined][] = [
    ['Full name', profile.fullName],
    ['Email', settings.contact.email],
    ['Phone', settings.contact.phone],
    ['City', settings.contact.city ?? profile.location],
    ['Notice period', noticeText(preferences.noticePeriodDays)],
    ['Total experience', years === null ? null : yearsText(years)],
    ['Current company', latest?.isCurrent ? latest.company : null],
    ['Current title', latest?.isCurrent ? latest.title : null],
    ['Preferred cities', preferences.locations.join(', ')],
    ['Web resume', page.isLive ? page.address : null],
    ...settings.contact.links.map((link): [string, string] => [linkName(link), link]),
  ];
  return {
    isReady: true,
    basics: basics.flatMap(([label, value]) => (value ? [{ label, value }] : [])).slice(0, 16),
    skills: experienceBySkill(profile, now),
    why: roleId === null ? null : await whyThisJob(userId, roleId, profile),
    jobs,
    hasResume: true,
    hasPay,
  };
}

const linkName = (link: string): string => {
  const host = /^(?:https?:\/\/)?(?:www\.)?([^/?#]+)/i.exec(link)?.[1]?.toLowerCase() ?? '';
  if (host.endsWith('linkedin.com')) return 'LinkedIn';
  if (host === 'github.com') return 'GitHub';
  return host || 'Link';
};

/** Only when the person presses "Show my pay" in their own browser. Never kept by the panel. */
export async function getPay(userId: number) {
  const { currentPayInr, minimumPayInr } = await getOwnPay(userId);
  return {
    items: [
      ...(currentPayInr === null
        ? []
        : [{ label: 'Current pay a year', value: shortRupees(currentPayInr) }]),
      ...(minimumPayInr === null
        ? []
        : [{ label: 'Lowest pay you accept', value: shortRupees(minimumPayInr) }]),
    ],
  };
}
