import { getApplyCopy } from '@/modules/apply';
import { listDebriefs } from '@/modules/debrief';
import { listOwnInterviews } from '@/modules/interviews';
import { listSearches } from '@/modules/job-search';
import { getNotes, listNotes } from '@/modules/notetaker';
import { listOwnOffers } from '@/modules/offers';
import { getPitchDocuments, listPitches } from '@/modules/pitch';
import { listPractice } from '@/modules/practice';
import { listPreps } from '@/modules/prep';
import { getConfirmedProfile, getExpectedPay, getOwnPay, getPreferences } from '@/modules/profile';

const LEFT_OUT = [
  'What you wrote in groups. It is on the groups’ own pages.',
  'Your LinkedIn connections and who your pitches went to. They are other people’s details.',
  'What was said in your interviews, word for word. The points noted from them are here.',
  'Recordings and the files you uploaded.',
];

/** One after another, so a long history does not take every database connection. */
async function each<T, R>(items: T[], read: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (const item of items) out.push(await read(item));
  return out;
}

/**
 * A person's own copy of what they gave Rolish and what was written for them. Built from the
 * reads their own screens use, field by field, so nothing internal and nobody else's details
 * come along by accident.
 */
export async function makeCopy(
  user: { id: number; email: string; displayName: string | null; createdAt: Date },
  now = new Date(),
) {
  const { id } = user;
  const profile = await getConfirmedProfile(id);
  const { isSaved, ...wants } = await getPreferences(id);
  const pitches = await each(await listPitches(id), async (pitch) => {
    const words = await getPitchDocuments(id, pitch.id);
    return {
      company: pitch.companyName,
      role: pitch.roleTitle,
      sentAt: pitch.sentAt,
      email: words && { subject: words.subject, body: words.body },
      caseStudy: words && { title: words.caseStudyTitle, body: words.caseStudyBody },
      resume: words?.resumeBody ?? null,
    };
  });
  const notes = await each(await listNotes(id), async (one) => ({
    company: one.companyName,
    role: one.roleTitle,
    startedAt: one.startedAt,
    points: ((await getNotes(id, one.id))?.points ?? []).map((point) => point.text),
  }));
  return {
    madeOn: now,
    notInThisFile: LEFT_OUT,
    account: { email: user.email, name: user.displayName, joinedOn: user.createdAt },
    profile: profile && {
      name: profile.fullName,
      headline: profile.headline,
      location: profile.location,
      summary: profile.summary,
      experience: profile.experience.map((job) => ({
        company: job.company,
        title: job.title,
        location: job.location,
        from: { year: job.startYear, month: job.startMonth },
        to: job.isCurrent ? 'now' : { year: job.endYear, month: job.endMonth },
        highlights: job.highlights.map((line) => line.text),
      })),
      education: profile.education.map((one) => ({
        institution: one.institution,
        degree: one.degree,
        fieldOfStudy: one.fieldOfStudy,
        from: one.startYear,
        to: one.endYear,
      })),
      skills: profile.skills.map((skill) => skill.name),
    },
    preferences: isSaved ? wants : null,
    payOnlyYouSee: await getOwnPay(id),
    expectedPayOnForms: await getExpectedPay(id),
    applying: await getApplyCopy(id),
    pitches,
    interviews: (await listOwnInterviews(id)).map((one) => ({
      company: one.companyName,
      role: one.roleTitle,
      status: one.status,
      format: one.format,
      startsAt: one.startsAt,
      minutes: one.durationMinutes,
    })),
    offers: (await listOwnOffers(id)).map((one) => ({
      company: one.companyName,
      role: one.roleTitle,
      status: one.status,
      kindOfWork: one.engagement,
      currency: one.currency,
      fixedYearly: one.fixedYearly,
      variableYearly: one.variableYearly,
      joiningBonus: one.joiningBonus,
      stock: one.esopText,
      rate: one.rate,
      ratePeriod: one.ratePeriod,
      startDate: one.startDate,
      answerBy: one.answerBy,
      note: one.note,
    })),
    prep: (await listPreps(id)).map((one) => ({
      company: one.companyName,
      role: one.roleTitle,
    })),
    latestPractice: (await listPractice(id)).map((one) => ({
      company: one.companyName,
      role: one.roleTitle,
      on: one.createdAt,
      answers: one.answers.map(({ question, body }) => ({ question, answer: body })),
    })),
    latestLooksBack: (await listDebriefs(id)).map((one) => ({
      company: one.companyName,
      role: one.roleTitle,
      heldOn: one.heldOn,
      wentWell: one.wentWell,
      wouldChange: one.wouldChange,
      learned: one.learned,
      liked: one.liked,
    })),
    interviewNotes: notes,
    savedSearches: (await listSearches(id)).map(({ name, query }) => ({ name, query })),
  };
}
