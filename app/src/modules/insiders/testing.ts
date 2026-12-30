import { getPool } from '@/lib/db';
import type { Notice } from '@/ports/notify';
import { captureNotices, codeIn } from '@/test/hiring';
import { createTestUser } from '@/test/users';
import { holdSlot, payForSession } from './booking';
import type { InsiderTerm } from './constants';
import {
  confirmInsiderWorkCode,
  getOwnInsider,
  requestInsiderWorkCode,
  saveAvailability,
  saveInsiderProfile,
} from './profile';

/** Fictional people for the insider tests. Used only by `*.test.ts`. */

/** Sunday 27 December 2026, noon in India. */
export const NOW = new Date('2026-12-27T06:30:00Z');
export const hours = (n: number, from: Date = NOW) => new Date(from.getTime() + n * 3_600_000);
export const minutes = (n: number, from: Date = NOW) => hours(n / 60, from);
/** Tuesday 29 December, 6:00 pm in India: free for every insider here. */
export const SLOT = new Date('2026-12-29T12:30:00Z');

export const ALL_TERMS: Record<InsiderTerm, boolean> = {
  outsideWorkAllowed: true,
  employerNotExcluded: true,
  noConfidential: true,
  noReferralSale: true,
};
export const PROFILE = {
  firstName: 'Ira',
  roleTitle: 'Engineering Manager',
  about: 'Four years on the payments team.',
  topics: ['team', 'interview_process'],
  languages: ['en', 'hi'],
  sessionMinutes: [20, 45],
  terms: ALL_TERMS,
};
export const EVERY_EVENING = {
  weekly: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    weekday,
    startMinute: 18 * 60,
    endMinute: 21 * 60,
  })),
  changes: [],
};

export async function rejection(
  promise: Promise<unknown>,
): Promise<{ code: string; message: string }> {
  try {
    await promise;
  } catch (error) {
    return error as { code: string; message: string };
  }
  throw new Error('It was expected to be refused, and was not.');
}

export async function addCompany(name: string, slug: string): Promise<number> {
  const { rows } = await getPool().query<{ id: number }>(
    'INSERT INTO companies (name, website_domain) VALUES ($1, $2) RETURNING id',
    [`${name} (fictional)`, `${slug}.example`],
  );
  return (rows[0] as { id: number }).id;
}

export async function nameUser(userId: number, name: string): Promise<void> {
  await getPool().query('UPDATE users SET display_name = $2 WHERE id = $1', [userId, name]);
}

/** An insider taken through the real work-email check. */
export async function addInsider(
  label: string,
  workEmail: string,
  over: { profile?: object; availability?: object; now?: Date } = {},
): Promise<{ userId: number; insiderId: number }> {
  const now = over.now ?? NOW;
  const notices = captureNotices();
  const userId = await createTestUser(label);
  await saveInsiderProfile(userId, { ...PROFILE, ...over.profile }, { now });
  await requestInsiderWorkCode(userId, workEmail, { ip: null, now });
  await confirmInsiderWorkCode(userId, codeIn(notices.at(-1)), { now });
  await saveAvailability(userId, { ...EVERY_EVENING, ...over.availability }, { now });
  const own = await getOwnInsider(userId, { now });
  if (!own) throw new Error('The test insider was not created.');
  return { userId, insiderId: own.insiderId };
}

export interface InsiderWorld {
  companyId: number;
  /** The insider, at Tidewater. */
  ira: number;
  insiderId: number;
  asha: number;
  ben: number;
  notices: Notice[];
}

export async function makeInsiderWorld(): Promise<InsiderWorld> {
  const companyId = await addCompany('Tidewater Pay', 'tidewater');
  const { userId: ira, insiderId } = await addInsider('ira', 'ira.w@tidewater.example');
  const asha = await createTestUser('asha');
  await nameUser(asha, 'Asha Surname');
  const ben = await createTestUser('ben');
  await nameUser(ben, 'Ben Surname');
  return { companyId, ira, insiderId, asha, ben, notices: captureNotices() };
}

/** Hold and pay: a confirmed session. */
export async function book(
  world: Pick<InsiderWorld, 'insiderId'>,
  candidate: number,
  options: { startsAt?: Date; minutes?: number; now?: Date } = {},
): Promise<number> {
  const now = options.now ?? NOW;
  const { sessionId } = await holdSlot(
    candidate,
    {
      insiderId: world.insiderId,
      minutes: options.minutes ?? 20,
      startsAt: (options.startsAt ?? SLOT).toISOString(),
      note: 'How does the team plan its work?',
    },
    { now },
  );
  await payForSession(candidate, sessionId, { agreed: true }, { now });
  return sessionId;
}

export async function sessionRow(id: number): Promise<Record<string, unknown>> {
  const { rows } = await getPool().query('SELECT * FROM insider_sessions WHERE id = $1', [id]);
  return rows[0] as Record<string, unknown>;
}

/** One confirmed session, written straight to the database. A side not given is made up. */
export async function insertBookedSession(input: {
  companyId: number;
  insiderId?: number;
  candidateId?: number;
}): Promise<number> {
  const insider = input.insiderId ?? (await createTestUser('ira'));
  const candidate = input.candidateId ?? (await createTestUser('ben'));
  const profile = await getPool().query<{ id: number }>(
    `INSERT INTO insider_profiles
       (user_id, first_name, role_title, topics, languages, session_minutes, prices_paise, terms_version, terms_accepted_at)
     VALUES ($1, 'Ira', 'Engineering Manager', '{team}', '{en}', '{20}', '{60000}', 'test', now()) RETURNING id`,
    [insider],
  );
  const { rows } = await getPool().query<{ id: number }>(
    `INSERT INTO insider_sessions (insider_profile_id, insider_user_id, candidate_user_id, company_id,
       minutes, starts_at, ends_at, price_paise, payout_paise, status, candidate_agreed_at,
       hold_expires_at, paid_at, meeting_link)
     VALUES ($1, $2, $3, $4, 20, $5, $5::timestamptz + interval '20 minutes', 50000, 40000,
       'confirmed', $6, $6, $6, 'https://meet.example/private-room') RETURNING id`,
    [profile.rows[0]?.id, insider, candidate, input.companyId, SLOT, NOW],
  );
  return (rows[0] as { id: number }).id;
}
