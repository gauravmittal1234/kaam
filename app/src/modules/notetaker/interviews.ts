import { listOwnApplications } from '@/modules/hiring';
import { listTracker, type TrackerStage } from '@/modules/outreach';
import { assertCandidate } from './access';
import { LIMITS, type EmployerCheckResponse, type Interview } from './contract';
import { findEmployerPolicy } from './employer-policies';
import { refuse } from './failure';

/**
 * The interviews a recording can be linked to: the candidate's own pitches that reached
 * somebody and are still open. Company and role names only.
 */

const OPEN_STAGES: TrackerStage[] = ['sent', 'replied', 'interview', 'offer'];

const nameOf = (text: string, fallback: string) =>
  text.replace(/\s+/g, ' ').trim().slice(0, 120).trim() || fallback;

interface Linkable extends Interview {
  pitchId: number;
  isOpen: boolean;
  at: Date;
}

async function linkable(userId: number): Promise<Linkable[]> {
  const [tracker, applications] = await Promise.all([
    listTracker(userId),
    listOwnApplications(userId),
  ]);
  const reached = new Map(applications.map((item) => [item.pitchId, item]));
  return tracker.items
    .filter((item) => item.sentAt !== null || reached.has(item.pitchId))
    .map((item) => {
      const application = reached.get(item.pitchId);
      const isClosed =
        ['closed', 'not_a_fit', 'withdrawn'].includes(item.stage) ||
        ['hired', 'not_moving_forward'].includes(application?.stage ?? '');
      return {
        id: `int_${item.pitchId}`,
        pitchId: item.pitchId,
        companyName: nameOf(item.companyName, 'Company'),
        roleTitle: nameOf(item.roleTitle, 'Role'),
        isOpen: !isClosed && (OPEN_STAGES.includes(item.stage) || application !== undefined),
        at: item.lastAt ?? item.sentAt ?? application?.receivedAt ?? new Date(0),
      };
    })
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

export async function listInterviews(userId: number): Promise<Interview[]> {
  await assertCandidate(userId);
  return (await linkable(userId))
    .filter((item) => item.isOpen)
    .slice(0, LIMITS.maxInterviews)
    .map(({ id, companyName, roleTitle }) => ({ id, companyName, roleTitle }));
}

/** The caller's own interview by its id, open or closed. Anyone else's is "not found". */
export async function ownInterview(
  userId: number,
  interviewId: string,
): Promise<Interview & { pitchId: number }> {
  const found = (await linkable(userId)).find((item) => item.id === interviewId);
  if (!found) throw refuse.notFound();
  return found;
}

export async function checkEmployer(
  userId: number,
  interviewId: string,
): Promise<EmployerCheckResponse> {
  await assertCandidate(userId);
  const { companyName } = await ownInterview(userId, interviewId);
  return { policy: findEmployerPolicy(companyName)?.policy ?? 'no_known_rule', companyName };
}

/** Company and role by pitch, for showing recordings. Closed ones too. */
export async function interviewNames(
  userId: number,
): Promise<Map<number, { companyName: string; roleTitle: string }>> {
  return new Map(
    (await linkable(userId)).map(({ pitchId, companyName, roleTitle }) => [
      pitchId,
      { companyName, roleTitle },
    ]),
  );
}
