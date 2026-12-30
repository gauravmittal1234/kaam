import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { getMatchOrScore } from '@/modules/matching';
import { listConnectionsAtCompany } from '@/modules/network';
import {
  getPitchIdsForRoles,
  getWriterChoice,
  isFinderOn,
  isPitchDraftingOn,
  mayOwnAiStart,
  ownAiAtLimit,
  ownAiNote,
} from '@/modules/pitch';
import { getAllowance } from '@/modules/plans';
import { LimitNote, PassLine } from '@/modules/plans/components';
import { getPitchRoute } from '@/modules/pitch-routes';
import { StartStep } from '@/modules/pitch-routes/components';
import { getRole } from '@/modules/roles';

export const metadata: Metadata = { title: 'Start a pitch' };
export const dynamic = 'force-dynamic';

/** Who a pitch would go to and whether that is open today, before a word of it is written. */
export default async function NewPitchPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const { role: raw } = await searchParams;
  const roleId = typeof raw === 'string' && /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : 0;
  if (roleId === 0 || roleId > 2_147_483_647) notFound();
  const started = (await getPitchIdsForRoles(user.id, [roleId])).get(roleId);
  if (started) redirect(`/pitches/${started}`);
  const [match, role, route] = await Promise.all([
    getMatchOrScore(user.id, roleId),
    getRole(roleId, user.id),
    getPitchRoute(user.id, roleId),
  ]);
  if (!match || !role || !route) notFound();
  const [known, allowance, chosen] = await Promise.all([
    listConnectionsAtCompany(user.id, role.companyId),
    getAllowance({ userId: user.id }, 'pitch'),
    getWriterChoice(user.id),
  ]);
  const here = `/pitches/new?role=${roleId}`;
  return (
    <StartStep
      role={{ id: role.id, title: role.title, companyName: role.companyName }}
      route={route}
      knownCount={known.total}
      canDraft={isPitchDraftingOn()}
      chosen={chosen}
      looksForPeople={isFinderOn()}
      left={<PassLine allowance={allowance} back={here} />}
      ownNote={ownAiNote(allowance)}
      canOwn={mayOwnAiStart(allowance)}
      usedUp={
        allowance.isAllowed ? null : (
          <LimitNote
            allowance={allowance}
            owner={{ userId: user.id }}
            back={here}
            also={ownAiAtLimit(allowance)}
          />
        )
      }
    />
  );
}
