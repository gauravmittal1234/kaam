import type { ConfirmedProfile } from '@/modules/profile';
import type { Known } from './choices';

/** The parts of a profile that new lines are compared with. */
export const knownFrom = (profile: ConfirmedProfile): Known => ({
  seenAt: profile.updatedAt.toISOString(),
  headline: profile.headline,
  location: profile.location,
  jobs: profile.experience.map(({ id, company, title, isCurrent, highlights }) => ({
    id,
    company,
    title,
    isCurrent,
    lines: highlights.map((line) => line.text),
  })),
  schools: profile.education.map((school) => school.institution),
  skills: profile.skills.map((skill) => skill.name),
});

const FEW_LINES = 3;
/** Too little to write a good pitch from: no job, or hardly a line about any. */
export const isThin = (profile: ConfirmedProfile): boolean =>
  profile.experience.reduce((sum, job) => sum + job.highlights.length, 0) < FEW_LINES;
