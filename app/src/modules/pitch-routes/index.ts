/**
 * How a pitch for a job can go out, said before it is written: applied with on Rolish, by
 * email to somebody who is known, or not by Rolish at all yet. It reads only what is stored,
 * so it costs nothing and can be asked for a whole list. It promises nothing: approving and
 * sending ask their own rules again. Other modules and routes import from here only.
 */
import { whenEachCanGo } from '@/modules/outreach';
import { knownRecipients, mailboxOf, notYetText } from '@/modules/pitch';
import { loadRouteRoles } from './queries';
import { canStartToday, type PitchRoute } from './types';

export { canStartToday, routeLine, routeText, shortDay, type PitchRoute } from './types';

interface Clock {
  now?: Date;
}

const NOTHING = { to: null, opensOn: null, reason: null };

/** The open way of each of these jobs for this candidate, by role. An unknown job is left out. */
export async function listPitchRoutes(
  userId: number,
  roleIds: number[],
  { now = new Date() }: Clock = {},
): Promise<Map<number, PitchRoute>> {
  const roles = await loadRouteRoles(userId, [...new Set(roleIds)]);
  const known = await knownRecipients(userId, roles, now);
  const { waits, bounced } = await whenEachCanGo(
    userId,
    roles.map(({ roleId }) => ({
      key: roleId,
      pitchId: known.get(roleId)?.pitchId ?? null,
      emails: (known.get(roleId)?.first ?? []).map((person) => person.email),
    })),
    { now },
  );
  return new Map(
    roles.map((role): [number, PitchRoute] => {
      const applyUrl =
        !role.asksRolish && !role.isDirect && /^https?:\/\//i.test(role.applyUrl)
          ? role.applyUrl
          : null;
      if (!role.isOpen || !role.mayBeWrittenTo)
        return [role.roleId, { kind: 'closed', isOpen: false, applyUrl, ...NOTHING }];
      if (role.asksRolish && role.canReceive)
        return [role.roleId, { kind: 'rolish', isOpen: true, applyUrl, ...NOTHING }];
      const to = known
        .get(role.roleId)
        ?.first.find((person) => !bounced.has(mailboxOf(person.email)));
      if (!to) return [role.roleId, { kind: 'none', isOpen: false, applyUrl, ...NOTHING }];
      const wait = waits.get(role.roleId) ?? null;
      return [
        role.roleId,
        {
          kind: to.type === 'careers_inbox' ? 'inbox' : 'person',
          isOpen: wait === null,
          to: { name: to.fullName, email: to.email },
          opensOn: wait?.from ?? null,
          reason: wait && notYetText(wait),
          applyUrl,
        },
      ];
    }),
  );
}

export async function getPitchRoute(
  userId: number,
  roleId: number,
  clock: Clock = {},
): Promise<PitchRoute | null> {
  return (await listPitchRoutes(userId, [roleId], clock)).get(roleId) ?? null;
}

/**
 * For "pitch your best match" and the like: the same jobs, those whose pitch can go today
 * first, then those with no address yet, each part in the order it came in. `routes` says what may be promised of each.
 */
export async function openRoutesFirst<T extends { roleId: number }>(
  userId: number,
  jobs: T[],
  clock: Clock = {},
): Promise<{ jobs: T[]; routes: Map<number, PitchRoute> }> {
  const routes = await listPitchRoutes(
    userId,
    jobs.map((job) => job.roleId),
    clock,
  );
  const place = (job: T) => {
    const route = routes.get(job.roleId);
    return route?.isOpen ? 0 : canStartToday(route) ? 1 : 2;
  };
  return { jobs: [0, 1, 2].flatMap((at) => jobs.filter((job) => place(job) === at)), routes };
}
