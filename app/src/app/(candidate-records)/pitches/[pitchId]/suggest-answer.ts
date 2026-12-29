import type { ConfirmedProfile, Preferences } from '@/modules/profile';
import { yearsWorked } from '@/lib/work-years';
import { namesSkillUnkept, roleFamilyOf } from '@/modules/matching';
import type { RoleQuestion } from '@/modules/hiring';

/**
 * An answer the candidate's own confirmed facts already give, offered and never filled in. Where
 * the profile does not say it plainly there is no suggestion, and never a "No": what a profile
 * leaves out is not a fact.
 */
export interface Suggestion {
  answer: string;
  /** Where it is from, so that they can check it. */
  from: string;
}

type Facts = {
  profile: Pick<ConfirmedProfile, 'experience' | 'skills' | 'location'>;
  preferences: Pick<Preferences, 'noticePeriodDays' | 'locations'>;
};

const NOTICE =
  /\bnotice\b|\b(how soon|when) (can|could) you (start|join)\b|\bdays could you start\b/i;
const YEARS = /\byears\b/i;
const PLACE =
  /\b(where|which city) (are|do) you (based|live|living|located)\b|\bcurrent (city|location)\b/i;

export function suggestAnswer(
  question: RoleQuestion,
  roleTitle: string,
  { profile, preferences }: Facts,
  now = new Date(),
): Suggestion | null {
  const { prompt, kind } = question;
  const notice = preferences.noticePeriodDays;
  if (NOTICE.test(prompt) && notice !== null) {
    if (kind === 'number')
      return { answer: String(notice), from: 'the notice on your preferences' };
    if (kind === 'text') {
      return {
        answer: notice === 0 ? 'I can start at once.' : `My notice period is ${notice} days.`,
        from: 'the notice on your preferences',
      };
    }
    return null;
  }
  const skill = profile.skills.find(
    ({ name }) => name.length > 1 && namesSkillUnkept(prompt, name),
  );
  if (kind === 'number' && YEARS.test(prompt)) {
    // Years with one skill are on no profile. Years in one kind of work are.
    if (skill) return null;
    const family = roleFamilyOf(prompt) ?? roleFamilyOf(roleTitle);
    const jobs = profile.experience.filter((job) => roleFamilyOf(job.title) === family);
    const years = family ? yearsWorked(jobs, now) : null;
    return years === null || years === 0
      ? null
      : {
          answer: String(years),
          from: `${jobs.length === 1 ? 'the job' : `the ${jobs.length} jobs`} of this kind on your profile`,
        };
  }
  if (kind === 'yes_no' && skill && /\b(have|do|did|can|are) you\b/i.test(prompt)) {
    return { answer: 'yes', from: `${skill.name}, a skill on your profile` };
  }
  if (PLACE.test(prompt) && profile.location) {
    if (kind === 'text') return { answer: profile.location, from: 'the place on your profile' };
    const place = profile.location.toLowerCase();
    const option = question.options.find((each) => place.includes(each.toLowerCase()));
    if (kind === 'choice' && option) return { answer: option, from: 'the place on your profile' };
  }
  return null;
}
