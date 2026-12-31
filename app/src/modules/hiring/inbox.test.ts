import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import {
  acceptSlot,
  askForOtherTimes,
  listOwnInterviews,
  proposeInterview,
  proposeNewTimes,
} from '@/modules/interviews';
import { answerOffer, makeOffer } from '@/modules/offers';
import { resetPorts } from '@/ports/registry';
import { setUpApplicationWorld, type ApplicationWorld } from '@/test/applications';
import { expectNoCandidatePay } from '@/test/hiring';
import { getApplication, markHiringThreadSeen, moveStage, sendHiringMessage } from './applications';
import { sendCandidateMessage } from './candidate';
import { countHiringWaiting, getHiringHome, listApplicants, listConversations } from './inbox';
import { NOT_NARROWED, type Narrowing } from './narrow';
import { needsOf, nextMove } from './next-move';
import { listArrivals } from './roles';

/** What waits for a company, across its roles, and that no other company is told any of it. */

const at = (time: string) => ({ now: new Date(`2026-12-26T${time}:00Z`) });
const PROPOSAL = {
  slots: ['2026-12-28T10:30', '2026-12-29T15:00'],
  durationMinutes: 45,
  format: 'video',
  place: 'https://meet.example.test/abc',
  attendees: 'Priya Example',
  note: '',
};
const OFFER = {
  engagement: 'full_time',
  fixedYearly: 4_000_000,
  variableYearly: null,
  joiningBonus: null,
  esopText: '',
  rate: null,
  ratePeriod: null,
  lengthMonths: null,
  startDate: null,
  answerBy: null,
  note: '',
};

let world: ApplicationWorld;
beforeEach(async () => {
  world = await setUpApplicationWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

/** Late on the day of the tests: before any interview they book. */
const LATE = at('12:00');
/**
 * What the home lists. Each time it also checks that the application's own page, the list and
 * the badge agree with the home about whose turn it is.
 */
const kinds = async (hiring = world.priya, options = LATE) => {
  const { attention } = await getHiringHome(hiring.actor, options);
  const found = attention.map((item) => item.kind);
  const application = await getApplication(hiring.actor, world.applicationId, {}, options);
  if (application) {
    expect(nextMove(application.state).isYours).toBe(found.length > 0);
    expect(needsOf(application.state)).toEqual(found);
    const [listed] = (await listApplicants(hiring.actor, {}, options)).items;
    expect(listed?.needs.map((need) => need.kind)).toEqual(found);
    expect((await countHiringWaiting(hiring.actor, options)).applicants).toBe(
      found.some((kind) => kind !== 'unanswered_message') ? 1 : 0,
    );
  }
  return found;
};
const badges = (hiring = world.priya) => countHiringWaiting(hiring.actor, LATE);

async function askedForOtherTimes(): Promise<number> {
  const { interviewId } = await proposeInterview(
    world.priya.actor,
    world.applicationId,
    PROPOSAL,
    at('07:00'),
  );
  const [slot] = (await listOwnInterviews(world.asha, at('07:05')))[0]!.slots;
  await acceptSlot(world.asha, interviewId, slot!.id, at('07:10'));
  await askForOtherTimes(world.asha, interviewId, 'After 5 pm, please', at('07:20'));
  return interviewId;
}

async function answered(answer: 'accepted' | 'declined'): Promise<void> {
  const { offerId } = await makeOffer(world.priya.actor, world.applicationId, OFFER, {
    ...at('08:00'),
    choices: { interviews: 'keep' },
  });
  await answerOffer(world.asha, offerId, answer, at('08:10'));
}

describe('what waits for a company', () => {
  it('lists a new application, and counts it', async () => {
    expect(await kinds()).toEqual(['new_application']);
    expect(await badges()).toEqual({ applicants: 1, messages: 0 });
    await moveStage(world.priya.actor, world.applicationId, 'shortlisted', at('07:00'));
    expect(await kinds()).toEqual(['interview_to_plan']);
    expect(await badges()).toEqual({ applicants: 1, messages: 0 });
    await moveStage(world.priya.actor, world.applicationId, 'offer', at('07:10'));
    expect(await kinds()).toEqual(['offer_to_make']);
    await moveStage(world.priya.actor, world.applicationId, 'not_moving_forward', at('07:20'));
    expect(await kinds()).toEqual([]);
    expect(await badges()).toEqual({ applicants: 0, messages: 0 });
  });

  it('waits while they choose a time and until the interview has ended, then asks again', async () => {
    const { interviewId } = await proposeInterview(
      world.priya.actor,
      world.applicationId,
      PROPOSAL,
      at('07:00'),
    );
    expect(await kinds()).toEqual([]);
    const [slot] = (await listOwnInterviews(world.asha, at('07:05')))[0]!.slots;
    await acceptSlot(world.asha, interviewId, slot!.id, at('07:10'));
    expect(await kinds()).toEqual([]);
    // 10:30 to 11:15 in India on 28 December.
    const during = { now: new Date('2026-12-28T05:30:00Z') };
    const over = { now: new Date('2026-12-28T05:46:00Z') };
    expect(await kinds(world.priya, during)).toEqual([]);
    expect(await kinds(world.priya, over)).toEqual(['interview_over']);
    expect((await getHiringHome(world.priya.actor, over)).attention[0]!.at).toEqual(
      new Date('2026-12-28T05:45:00Z'),
    );
  });

  it('waits while an offer is with them', async () => {
    await makeOffer(world.priya.actor, world.applicationId, OFFER, at('08:00'));
    expect(await kinds()).toEqual([]);
  });

  it('asks nothing about a message once the application is closed', async () => {
    await sendHiringMessage(world.priya.actor, world.applicationId, 'Hello', at('07:30'));
    await sendCandidateMessage(world.asha, world.applicationId, 'Hello back', at('07:40'));
    expect(await kinds()).toEqual(['unanswered_message', 'new_application']);
    await moveStage(world.priya.actor, world.applicationId, 'not_moving_forward', at('07:50'));
    expect(await kinds()).toEqual([]);
    // It can still be read: Messages counts it until someone opens it.
    expect(await badges()).toEqual({ applicants: 0, messages: 1 });
  });

  it('says when the candidate asked for other interview times, until new ones are offered', async () => {
    const interviewId = await askedForOtherTimes();
    const { attention } = await getHiringHome(world.priya.actor);
    expect(attention).toEqual([
      expect.objectContaining({
        kind: 'times_asked',
        note: 'After 5 pm, please',
        candidateName: 'Asha Sample',
        applicationId: world.applicationId,
        at: at('07:20').now,
      }),
    ]);
    expect(await badges()).toMatchObject({ applicants: 1 });
    await proposeNewTimes(world.priya.actor, interviewId, PROPOSAL, at('07:30'));
    expect(await kinds()).toEqual([]);
  });

  it('says when an offer was accepted, until the application is closed', async () => {
    await answered('accepted');
    expect(await kinds()).toEqual(['offer_accepted']);
    expect(await badges()).toMatchObject({ applicants: 1 });
    await sendHiringMessage(world.priya.actor, world.applicationId, 'Wonderful!', at('08:20'));
    expect(await kinds()).toEqual(['offer_accepted']);
    await moveStage(world.priya.actor, world.applicationId, 'hired', at('08:30'));
    expect(await kinds()).toEqual([]);
  });

  it('says when an offer was declined, until the team writes back or offers again', async () => {
    await answered('declined');
    expect(await kinds()).toEqual(['offer_declined']);
    await makeOffer(world.priya.actor, world.applicationId, OFFER, at('08:20'));
    expect(await kinds()).toEqual([]);
    const { rows } = await getPool().query<{ id: number }>('SELECT max(id) AS id FROM offers');
    await answerOffer(world.asha, rows[0]!.id, 'declined', at('08:30'));
    expect(await kinds()).toEqual(['offer_declined']);
    await sendHiringMessage(world.priya.actor, world.applicationId, 'Thank you.', at('08:40'));
    expect(await kinds()).toEqual([]);
  });

  it('puts the most pressing first and never gives a figure away', async () => {
    await askedForOtherTimes();
    await sendHiringMessage(world.priya.actor, world.applicationId, 'Hello', at('07:30'));
    await sendCandidateMessage(world.asha, world.applicationId, 'Hello back', at('07:40'));
    await answered('declined');
    const home = await getHiringHome(world.priya.actor);
    expect(home.attention.map((item) => item.kind)).toEqual([
      'times_asked',
      'offer_declined',
      'unanswered_message',
    ]);
    expectNoCandidatePay(home);
    expect(JSON.stringify(home)).not.toContain('4000000');
  });
});

describe('applicants across roles', () => {
  it('gives what the row shows and nothing more about the person', async () => {
    const list = await listApplicants(world.priya.actor);
    expect(list).toMatchObject({ total: 1, counts: { new: 1 } });
    expect(list.roles).toEqual([
      expect.objectContaining({ roleId: world.roleId, total: 1, isOpen: true }),
    ]);
    expect(Object.keys(list.items[0]!).sort()).toEqual([
      'applicationId',
      'background',
      'candidateName',
      'headline',
      'idea',
      'needs',
      'receivedAt',
      'roleId',
      'roleTitle',
      'shared',
      'source',
      'stage',
    ]);
    expect(list.items[0]!.idea).toBe('A first 90 days for checkout');
    expectNoCandidatePay(list);
    expect(JSON.stringify(list)).not.toMatch(/@|candidateUserId|pitchId/);
  });

  it('filters by role and stage, and keeps the counts of the other stages', async () => {
    const { actor } = world.priya;
    expect((await listApplicants(actor, { stage: 'offer' })).items).toEqual([]);
    expect((await listApplicants(actor, { stage: 'offer' })).counts.new).toBe(1);
    expect(
      (await listApplicants(actor, { stage: 'new', roleId: world.roleId })).items,
    ).toHaveLength(1);
    expect(await listApplicants(actor, { roleId: 2_000_000_000 })).toMatchObject({
      items: [],
      total: 0,
    });
  });

  it('searches what they sent, by the start of each word, and counts only who is found', async () => {
    const { actor } = world.priya;
    await getPool().query(`UPDATE applications SET resume_body = $1, shared_city = 'Pune'`, [
      'Asha Sample\nProduct Manager\n\nSkills\n(Kubernetes), C++ and R_lang',
    ]);
    const find = async (words: string, change: Partial<Narrowing> = {}) => {
      const list = await listApplicants(actor, {
        narrowing: { ...NOT_NARROWED, words, ...change },
      });
      expect(list.everyone).toBe(1);
      expect(list.counts.new).toBe(list.items.length);
      return list.total;
    };
    // A word after a bracket or a new line, and several words in any order.
    for (const words of ['kuber', 'manager prod', 'C++', 'R_l', 'checkout days']) {
      expect(await find(words), words).toBe(1);
    }
    for (const words of ['bernetes', 'kuber nobody', '.*', '%', '\\', "'"]) {
      expect(await find(words), words).toBe(0);
    }
    expect(await find('kuber', { cities: ['pune'] })).toBe(1);
    expect(await find('kuber', { cities: ['delhi'] })).toBe(0);
    // Never what is not sent, such as the address they sign in with.
    expect(await find('example.test')).toBe(0);
    expect(
      (await listApplicants(world.zed.actor, { narrowing: { ...NOT_NARROWED, words: 'kuber' } }))
        .items,
    ).toEqual([]);
  });

  it('looks through everybody, and gives them by the page', async () => {
    const { actor } = world.priya;
    const NOW = new Date();
    // 520 people who came later than the first one. Each has a year of work more than the last.
    await getPool().query(`WITH people AS (
        INSERT INTO users (email, kind) SELECT 'n' || n || '@example.test', 'candidate'
        FROM generate_series(1, 520) n RETURNING id, email
      ), sent AS (
        INSERT INTO pitches (user_id, company_id, role_id, status)
        SELECT people.id, p.company_id, p.role_id, 'needs_review'
        FROM people, (SELECT company_id, role_id FROM pitches ORDER BY id LIMIT 1) p
        RETURNING id, user_id
      )
      INSERT INTO applications (role_id, company_id, candidate_user_id, pitch_id, source,
        candidate_name, email_subject, email_body, case_study_body, resume_body, content_hash,
        shared_notice_days, shared_city, created_at)
      SELECT a.role_id, a.company_id, sent.user_id, sent.id, a.source, 'Person ' || sent.user_id,
        a.email_subject, a.email_body, a.case_study_body,
        concat_ws(chr(10), 'Person', 'Analyst', '', 'Experience', 'Analyst — Example Works · '
          || 'Jan ' || 2024 - sent.id % 20 || CASE WHEN sent.id % 7 = 0
            THEN ' to Dec 2025' ELSE ' to now' END, '', 'Skills', 'SQL'),
        a.content_hash, sent.id % 100, CASE WHEN sent.id % 2 = 0 THEN 'Dubai' ELSE 'Pune' END,
        a.created_at + interval '1 hour'
      FROM sent, (SELECT * FROM applications ORDER BY id LIMIT 1) a`);
    const list = (change: Partial<Narrowing> = {}, page?: number) =>
      listApplicants(actor, { narrowing: { ...NOT_NARROWED, ...change }, page }, { now: NOW });
    const first = await list();
    expect(first).toMatchObject({ total: 521, everyone: 521, shown: 521, page: 1, pages: 2 });
    const second = await list({}, 2);
    expect([first.items.length, second.items.length]).toEqual([500, 21]);
    const all = [...first.items, ...second.items];
    expect(new Set(all.map((item) => item.applicationId)).size).toBe(521);
    // Past the end is the last page.
    expect((await list({}, 9)).page).toBe(2);
    // The oldest one, on the second page, is found.
    expect((await list({ words: 'Asha' })).items.map((item) => item.candidateName)).toEqual([
      expect.stringMatching(/^Asha/),
    ]);
    const years = (item: (typeof all)[number]) => item.background.years ?? -1;
    for (const minYears of [2, 10, 15]) {
      const found = await list({ minYears });
      expect(found.shown, String(minYears)).toBe(
        all.filter((item) => years(item) >= minYears).length,
      );
      expect(found.items.every((item) => years(item) >= minYears)).toBe(true);
    }
    expect((await list({ cities: ['dubai'] })).shown).toBe(260);
    expect((await list({ maxNotice: 30 })).shown).toBe(
      all.filter(({ shared }) => shared.noticeDays !== null && shared.noticeDays <= 30).length,
    );
    expect(years(all[0]!)).toBeGreaterThan(0);
    const byYears = (await list({ sort: 'years' })).items.map(years);
    expect(byYears).toEqual([...byYears].sort((a, b) => b - a));
    expect(first.choices.cities).toEqual([
      { value: 'dubai', label: 'Dubai', count: 260 },
      { value: 'pune', label: 'Pune', count: expect.any(Number) },
    ]);
    // A year later those who still work there have a year more.
    const later = new Date(NOW.getTime() + 366 * 86_400_000);
    const more = await listApplicants(
      actor,
      { narrowing: { ...NOT_NARROWED, minYears: 15 } },
      { now: later },
    );
    expect(more.shown).toBeGreaterThan((await list({ minYears: 15 })).shown);
  });

  it('puts whoever needs something before whoever came later', async () => {
    // A second, later application that waits for nothing, made from the first one's row.
    await getPool().query(`WITH person AS (
        INSERT INTO users (email, kind) VALUES ('later@example.test', 'candidate') RETURNING id
      ), pitch AS (
        INSERT INTO pitches (user_id, company_id, role_id, status)
        SELECT person.id, p.company_id, p.role_id, 'needs_review' FROM person, pitches p LIMIT 1
        RETURNING id, user_id
      )
      INSERT INTO applications (role_id, company_id, candidate_user_id, pitch_id, source,
        candidate_name, email_subject, email_body, case_study_body, resume_body, content_hash,
        stage, created_at)
      SELECT a.role_id, a.company_id, pitch.user_id, pitch.id, a.source, 'Later Example',
        a.email_subject, a.email_body, a.case_study_body, a.resume_body, a.content_hash,
        'hired', a.created_at + interval '1 hour' FROM applications a, pitch`);
    const { items } = await listApplicants(world.priya.actor);
    expect(items.map((item) => item.candidateName)).toEqual(['Asha Sample', 'Later Example']);
  });
});

describe('conversations', () => {
  it('lists threads with the last words, unread until someone opens them', async () => {
    const { actor } = world.priya;
    expect(await listConversations(actor)).toEqual([]);
    await sendHiringMessage(actor, world.applicationId, 'Could we talk?', at('07:00'));
    expect(await listConversations(actor)).toEqual([
      expect.objectContaining({ lastSide: 'hiring', lastBody: 'Could we talk?', unread: 0 }),
    ]);
    await sendCandidateMessage(world.asha, world.applicationId, 'Tuesday works.', at('07:10'));
    expect(await listConversations(actor)).toEqual([
      expect.objectContaining({ lastSide: 'candidate', lastBody: 'Tuesday works.', unread: 1 }),
    ]);
    expect(await badges()).toMatchObject({ messages: 1 });
    await markHiringThreadSeen(actor, world.applicationId, at('07:20'));
    expect(await badges()).toMatchObject({ messages: 0 });
    // Read is not answered: the home still asks for a reply.
    expect(await kinds()).toContain('unanswered_message');
  });
});

describe('another company', () => {
  it('sees nothing of any of it, even with the ids', async () => {
    await askedForOtherTimes();
    await sendHiringMessage(world.priya.actor, world.applicationId, 'Hello', at('07:30'));
    await sendCandidateMessage(world.asha, world.applicationId, 'Hello back', at('07:40'));
    await answered('accepted');
    const { zed } = world;
    expect((await getHiringHome(zed.actor)).attention).toEqual([]);
    expect(await listConversations(zed.actor)).toEqual([]);
    expect(await badges(zed)).toEqual({ applicants: 0, messages: 0 });
    for (const filter of [{}, { roleId: world.roleId }, { stage: 'offer' as const }]) {
      const list = await listApplicants(zed.actor, filter);
      expect(list).toMatchObject({ items: [], total: 0, roles: [] });
      expect(JSON.stringify(list)).not.toContain('Asha');
    }
    // The people it is for do see it.
    expect(await badges(world.ravi)).toEqual({ applicants: 1, messages: 1 });
    expect((await listApplicants(world.ravi.actor)).items).toHaveLength(1);
  });

  it('nor does a company Rolish has not reviewed', async () => {
    // Tidewater is a listed company, which counts as reviewed. Make it one its team added.
    await getPool().query(
      'UPDATE companies SET created_by_user_id = $1, reviewed_at = NULL WHERE id = $2',
      [world.priya.actor.userId, world.companyId],
    );
    expect((await listApplicants(world.priya.actor)).items).toEqual([]);
    expect(await listConversations(world.priya.actor)).toEqual([]);
    expect(await badges()).toEqual({ applicants: 0, messages: 0 });
    expect(await kinds()).toEqual([]);
  });
});

describe('arrivals by day', () => {
  const daysOf = async (now: string) =>
    (await listArrivals(world.priya.actor, { now: new Date(now) })).get(world.roleId);

  it('counts an application on the day it came in, in India time', async () => {
    // The world's application came in on 26 December.
    const today = await daysOf('2026-12-26T18:00:00Z');
    expect(today).toHaveLength(14);
    expect(today?.at(-1)).toBe(1);
    // Half past midnight in India: already the next day.
    const next = await daysOf('2026-12-26T19:00:00Z');
    expect(next?.slice(-2)).toEqual([1, 0]);
    expect(await daysOf('2027-01-20T06:00:00Z')).toBeUndefined();
  });

  it('tells another company nothing', async () => {
    const other = await listArrivals(
      { ...world.priya.actor, companyId: world.companyId + 999 },
      LATE,
    );
    expect(other.size).toBe(0);
  });
});
