import { beforeEach, describe, expect, it } from 'vitest';
import { getPool } from '@/lib/db';
import { HOLD_REASONS, holdCompany } from '@/modules/companies';
import {
  addRecipient,
  approvePitch,
  getPitch,
  listPitches,
  planRecipients,
  runPitchGeneration,
  saveDocument,
} from '@/modules/pitch';
import { NO_POSTING_LINE } from '@/modules/pitch/direct';
import {
  addCandidate,
  claimsFrom,
  EVIDENCE,
  latestRunId,
  S,
  setUpPitchWorld,
  verdictsFrom,
  type PitchWorld,
} from '@/test/pitch';
import { searchCompanies, writeToCompany } from '.';

const NEWS = '12 November 2026: We opened card machines to shops in Pune.';
const WHY = 'On 12 November 2026 you opened card machines to shops in Pune.';
const NOW = new Date('2026-12-29T06:00:00Z');
const WORK = 'Product management for checkout';

let world: PitchWorld;
beforeEach(async () => {
  world = await setUpPitchWorld({ sizeBand: '11-50' });
  world.web.set('https://tidewater.example/about', { title: 'News', text: `Our news\n${NEWS}` });
});

/** The standard draft, which also talks of a post, and a dated reason to write now. */
const draft = (whyNow: unknown) => ({
  ...world.draft((value) => {
    value.email.paragraphs = [
      `${S.merchants} ${S.plan2}`,
      `${S.who} ${S.result} ${S.role} You recently raised money.`,
      S.ask,
    ];
  }),
  whyNow,
});

async function run(pitchId: number, whyNow: (pageId: string) => unknown = () => null) {
  const runId = await latestRunId(pitchId);
  // Page ids are given while research runs, so the answer reads them from the request.
  world.llm.answer('pitch.write', (request) => {
    const label = request.data?.find((item) => item.text.includes(NEWS))?.label ?? '';
    return draft(whyNow(label.replace('source ', '')));
  });
  world.llm.answer('pitch.claims', claimsFrom({ ...EVIDENCE, [WHY]: NEWS }));
  world.llm.answer('pitch.verify', verdictsFrom());
  await runPitchGeneration(pitchId, runId, { now: NOW });
}

describe('writeToCompany', () => {
  it('writes an honest email with no job in it, and why now from a dated page', async () => {
    const { pitchId } = await writeToCompany(world.asha, {
      companyId: world.companyId,
      work: WORK,
    });
    await run(pitchId, (sourceId) => ({ sentence: WHY, sourceId, quote: NEWS }));
    const pitch = await getPitch(world.asha, pitchId);
    expect(pitch?.failure).toBeNull();
    expect(pitch?.role).toMatchObject({ title: WORK, isDirect: true, isPrivate: true });
    const body = pitch?.documents?.email.body ?? '';
    expect(body).toContain(`\n\n${WHY} ${S.merchants}`);
    expect(body).toContain(NO_POSTING_LINE);
    expect(body).toContain(S.result);
    expect(body).not.toContain('Your post');
    expect(body).not.toContain('recently');
    const request = world.llm.requests.find((item) => item.task === 'pitch.write');
    expect(JSON.stringify(request)).not.toContain('source job_post');
    expect(pitch?.claims.some((claim) => claim.sourceKind === 'job_post')).toBe(false);
  });

  it('leaves why now out when no page gives a date', async () => {
    const { pitchId } = await writeToCompany(world.asha, {
      companyId: world.companyId,
      work: WORK,
    });
    await run(pitchId, (sourceId) => ({
      sentence: WHY,
      sourceId,
      quote: 'We opened card machines to shops in Pune.',
    }));
    expect((await getPitch(world.asha, pitchId))?.documents?.email.body).not.toContain(WHY);
  });

  it('cannot be approved once the email stops saying that there is no posting', async () => {
    const { pitchId } = await writeToCompany(world.asha, {
      companyId: world.companyId,
      work: WORK,
    });
    await run(pitchId);
    await addRecipient(world.asha, pitchId, {
      type: 'founder',
      fullName: 'Mira Sample',
      email: 'mira@tidewater.example',
    });
    const before = await getPitch(world.asha, pitchId);
    expect(before?.plan?.to?.type).toBe('founder');
    const { title, body, versionNo } = before!.documents!.email;
    await saveDocument(world.asha, pitchId, 'email', {
      title,
      body: body.replace(NO_POSTING_LINE, ''),
      versionNo,
    });
    expect((await getPitch(world.asha, pitchId))?.approval.blockers.join()).toContain(
      'does not answer a job post',
    );
    await expect(approvePitch(world.asha, pitchId)).rejects.toThrow();
  });

  it('opens the same pitch for the same company and work', async () => {
    const input = { companyId: world.companyId, work: WORK };
    const first = await writeToCompany(world.asha, input);
    const again = await writeToCompany(world.asha, { ...input, work: WORK.toUpperCase() });
    expect(again).toEqual({ pitchId: first.pitchId, created: false });
    expect(await listPitches(world.asha)).toMatchObject([{ isDirect: true }]);
  });

  it('takes a company by its website, for this person alone', async () => {
    world.web.set('https://harbour.example/', {
      title: 'Harbour',
      text: 'Harbour Money sells to shops.',
    });
    const { pitchId } = await writeToCompany(world.asha, {
      company: 'Harbour Money',
      website: 'https://www.harbour.example/',
      work: WORK,
      sizeTier: 'small',
    });
    expect((await getPitch(world.asha, pitchId))?.company).toMatchObject({ isOnHold: false });
    expect(await searchCompanies('Harbour')).toEqual([]);
    expect(await searchCompanies('tide')).toMatchObject([{ id: world.companyId }]);
    const { rows } = await getPool().query('SELECT id FROM companies WHERE is_private');
    const ben = await addCandidate('ben');
    await expect(writeToCompany(ben, { companyId: rows[0].id, work: WORK })).rejects.toThrow(
      'not found',
    );
  });

  it('refuses a held company by id, by name and by website', async () => {
    await holdCompany(world.companyId, { reason: HOLD_REASONS[0], by: 'staff' });
    for (const input of [
      { companyId: world.companyId },
      { company: 'Tidewater Pay (fictional)', website: 'elsewhere.example' },
      { company: 'Other name', website: 'tidewater.example' },
    ]) {
      await expect(writeToCompany(world.asha, { ...input, work: WORK })).rejects.toThrow('on hold');
    }
  });

  it('stops a private company’s pitch when the same company is held later', async () => {
    world.web.set('https://harbour.example/', { text: 'Harbour Money sells to shops.' });
    const { pitchId } = await writeToCompany(world.asha, {
      company: 'Harbour Money',
      website: 'harbour.example',
      work: WORK,
    });
    await getPool().query(
      `INSERT INTO companies (name, website_domain, reviewed_at, held_at, hold_reason, held_by)
       VALUES ('Harbour', 'harbour.example', now(), now(), $1, 'staff')`,
      [HOLD_REASONS[0]],
    );
    expect((await getPitch(world.asha, pitchId))?.company.isOnHold).toBe(true);
  });

  it('asks for a website it can open', async () => {
    const input = { company: 'Nowhere', work: WORK };
    await expect(writeToCompany(world.asha, input)).rejects.toThrow('Add the company’s website');
    await expect(
      writeToCompany(world.asha, { ...input, website: 'nowhere.example' }),
    ).rejects.toThrow('could not open');
    await expect(
      writeToCompany(world.asha, { ...input, website: 'https://192.168.1.1' }),
    ).rejects.toThrow('not a public website');
  });
});

it('puts a person before the inbox when a small company has posted nothing', () => {
  const people = (['careers_inbox', 'hiring_manager'] as const).map((type, id) => ({
    id,
    type,
    email: `${type}@x.example`,
  }));
  expect(planRecipients('small', people, true).to?.type).toBe('hiring_manager');
  expect(planRecipients('small', people).to?.type).toBe('careers_inbox');
});
