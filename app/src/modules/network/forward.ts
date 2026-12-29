import { getPostedRoleInfo } from '@/modules/hiring';
import { evidencePairs } from '@/modules/matching';
import { getConfirmedProfile } from '@/modules/profile';
import { getRole } from '@/modules/roles';
import { forwardBlock } from './message';

/**
 * The part of a note somebody at the company can pass on, for one job and one candidate.
 * Null without a confirmed profile or an open job. The proof comes from
 * the pairs the job page shows under "Why you", else from their newest job.
 */
export async function writeForward(userId: number, roleId: number): Promise<string | null> {
  const [profile, role] = await Promise.all([getConfirmedProfile(userId), getRole(roleId)]);
  if (!profile || !role?.isOpen) return null;
  // A job that takes applications here has no posting elsewhere: its address is only the company's.
  const posted = role.provider === 'kaam' ? await getPostedRoleInfo(role.id) : null;
  const isHere = posted?.applyMethod === 'kaam';
  const latest = profile.experience.find((job) => job.isCurrent) ?? profile.experience[0];
  return forwardBlock({
    role: { title: role.title, companyName: role.companyName },
    link: isHere || !/^https:\/\//i.test(role.applyUrl) ? null : role.applyUrl,
    reasons: evidencePairs(role.descriptionText, profile),
    latest: latest
      ? {
          title: latest.title,
          company: latest.company,
          highlights: latest.highlights.map(({ text }) => text),
        }
      : null,
  });
}
