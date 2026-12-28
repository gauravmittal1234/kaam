import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { approvePitch, setVoiceIntroIncluded } from '@/modules/pitch';
import { deleteVoiceIntro, saveVoiceIntro } from '@/modules/profile';
import { resetPorts } from '@/ports/registry';
import { fakeAudio } from '@/test/audio';
import {
  eventKinds,
  PRIYA,
  RAVI,
  sendPitch,
  setUpOutreachWorld,
  type OutreachWorld,
} from '@/test/outreach';
import { addCandidate, S } from '@/test/pitch';
import {
  getPublicPage,
  getTrackerPitch,
  listTracker,
  PAGE_VIEW_GAP_SECONDS,
  readPageVoice,
  recordChannelOpened,
  recordPageView,
  requestSend,
  setPageEnabled,
} from './index';

let world: OutreachWorld;
let token: string;
const NOW = new Date('2026-12-26T06:00:00Z');
const at = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);
const BROWSER =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
afterEach(() => resetPorts());
afterAll(() => closeDb());

const tokenOf = async () =>
  (
    await getPool().query<{ page_token: string }>(
      'SELECT page_token FROM pitch_outreach WHERE pitch_id = $1',
      [world.pitchId],
    )
  ).rows[0]!.page_token;

describe('the public pitch page', () => {
  beforeEach(async () => {
    world = await setUpOutreachWorld();
  });

  it('has an address with at least 128 bits of randomness and nothing else in it', async () => {
    await sendPitch(world, NOW);
    token = await tokenOf();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    const view = (await getTrackerPitch(world.asha, world.pitchId))!;
    expect(view.page!.url).toBe(`http://localhost:3100/p/${token}`);
  });

  it('does not exist until the email has gone', async () => {
    await approvePitch(world.asha, world.pitchId, { now: NOW });
    await requestSend(world.asha, world.pitchId, { now: NOW });
    expect(await getPublicPage(await tokenOf())).toBeNull();
  });

  it('shows the case study and nothing private', async () => {
    await sendPitch(world, NOW);
    const page = (await getPublicPage(await tokenOf()))!;
    expect(page).toEqual({
      candidateName: 'Asha Sample',
      roleTitle: expect.any(String),
      isDirect: false,
      companyName: expect.stringContaining('Tidewater Pay'),
      caseStudyTitle: S.title,
      caseStudyBody: expect.stringContaining(S.merchants),
      hasVoiceIntro: false,
    });
    const everything = JSON.stringify(page);
    // No recipients, no address of the candidate, no pay, no phone number.
    expect(everything).not.toContain(PRIYA);
    expect(everything).not.toContain(RAVI);
    expect(everything).not.toMatch(/@|₹|lakh|salary|\+91|\d{10}/i);
  });

  it('answers nothing for a wrong, malformed or guessed address', async () => {
    await sendPitch(world, NOW);
    for (const bad of [
      '',
      'abc',
      String(world.pitchId),
      `${await tokenOf()}x`,
      'a'.repeat(43),
      '../x',
    ]) {
      expect(await getPublicPage(bad)).toBeNull();
      expect(await recordPageView(bad, { userAgent: BROWSER })).toBe(false);
      expect(await readPageVoice(bad)).toBeNull();
    }
  });

  it('can be turned off by its owner only, and then is gone', async () => {
    await sendPitch(world, NOW);
    token = await tokenOf();
    const other = await addCandidate('other');
    await expect(setPageEnabled(other, world.pitchId, false)).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(await getPublicPage(token)).not.toBeNull();
    await setPageEnabled(world.asha, world.pitchId, false);
    expect(await getPublicPage(token)).toBeNull();
    expect(await recordPageView(token, { userAgent: BROWSER })).toBe(false);
    expect((await getTrackerPitch(world.asha, world.pitchId))!.page!.isEnabled).toBe(false);
    await setPageEnabled(world.asha, world.pitchId, true);
    expect(await getPublicPage(token)).not.toBeNull();
    expect(await eventKinds(world.pitchId)).toEqual(
      expect.arrayContaining(['page_turned_off', 'page_turned_on']),
    );
  });

  it('plays the voice intro only when it was approved with the pitch', async () => {
    await saveVoiceIntro(world.asha, {
      bytes: fakeAudio('webm'),
      contentType: 'audio/webm',
      durationSeconds: 30,
    });
    await setVoiceIntroIncluded(world.asha, world.pitchId, true);
    await sendPitch(world, NOW);
    token = await tokenOf();
    expect((await getPublicPage(token))!.hasVoiceIntro).toBe(true);
    const audio = await readPageVoice(token);
    expect(audio?.contentType).toBe('audio/webm');
    expect(audio?.bytes.length).toBeGreaterThan(0);
    await setPageEnabled(world.asha, world.pitchId, false);
    expect(await readPageVoice(token)).toBeNull();
  });
});

describe('a voice intro that is replaced or deleted after sending', () => {
  beforeEach(async () => {
    world = await setUpOutreachWorld();
  });

  it('shows no player once the recording the pitch went out with is gone', async () => {
    const record = () =>
      saveVoiceIntro(world.asha, {
        bytes: fakeAudio('webm'),
        contentType: 'audio/webm',
        durationSeconds: 30,
      });
    await record();
    await setVoiceIntroIncluded(world.asha, world.pitchId, true);
    await sendPitch(world, NOW);
    token = await tokenOf();
    expect((await getPublicPage(token))!.hasVoiceIntro).toBe(true);

    // Recorded again: the new one was never approved with this pitch, and the old is gone.
    await record();
    expect((await getPublicPage(token))!.hasVoiceIntro).toBe(false);
    expect(await readPageVoice(token)).toBeNull();

    await deleteVoiceIntro(world.asha);
    expect((await getPublicPage(token))!.hasVoiceIntro).toBe(false);
  });
});

describe('link views', () => {
  beforeEach(async () => {
    world = await setUpOutreachWorld();
    await sendPitch(world, NOW);
    token = await tokenOf();
  });

  it('are all counted on the pitch’s own screen, however many there are', async () => {
    await getPool().query(
      `INSERT INTO outreach_events (pitch_id, user_id, kind, occurred_at)
       SELECT $1, $2, 'link_viewed', $3::timestamptz + (n || ' hours')::interval
       FROM generate_series(1, 320) AS n`,
      [world.pitchId, world.asha, NOW.toISOString()],
    );
    const view = (await getTrackerPitch(world.asha, world.pitchId))!;
    expect(view.page).toMatchObject({
      viewCount: 320,
      lastViewedAt: new Date(NOW.getTime() + 320 * 60 * 60 * 1000),
    });
    // The list screen says the same.
    const item = (await listTracker(world.asha, {})).items.find(
      (row) => row.pitchId === world.pitchId,
    );
    expect(item?.viewCount).toBe(320);
  });

  it('are counted with a time and nothing about who looked', async () => {
    expect(await recordPageView(token, { userAgent: BROWSER, now: at(100) })).toBe(true);
    expect(
      await recordPageView(token, { userAgent: BROWSER, now: at(100 + 2 * PAGE_VIEW_GAP_SECONDS) }),
    ).toBe(true);
    const view = (await getTrackerPitch(world.asha, world.pitchId))!;
    expect(view.page).toMatchObject({ viewCount: 2 });
    expect(view.page!.lastViewedAt).toEqual(at(100 + 2 * PAGE_VIEW_GAP_SECONDS));
    expect(view.timeline.filter((event) => event.kind === 'link_viewed')).toHaveLength(2);
    const { rows } = await getPool().query(
      `SELECT * FROM outreach_events WHERE kind = 'link_viewed'`,
    );
    for (const row of rows) {
      expect(row.detail).toBeNull();
      expect(JSON.stringify(row)).not.toMatch(/Mozilla|Chrome|127\.0\.0\.1/);
    }
    // The table has nowhere to put an address or a browser.
    const columns = await getPool().query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'outreach_events'`,
    );
    expect(columns.rows.map((row) => row.column_name).join(',')).not.toMatch(
      /ip|agent|viewer|referr/,
    );
  });

  it('ignores link-preview bots and scanners that say what they are, and requests with no browser name', async () => {
    for (const userAgent of [
      'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
      'WhatsApp/2.23.20.0',
      'facebookexternalhit/1.1',
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)',
      'Twitterbot/1.0',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 GoogleImageProxy',
      'curl/8.4.0',
      'python-requests/2.31',
      'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/120.0',
      '',
      null,
    ]) {
      expect(await recordPageView(token, { userAgent, now: at(1000) })).toBe(false);
    }
    expect((await getTrackerPitch(world.asha, world.pitchId))!.page!.viewCount).toBe(0);
  });

  it('counts a burst of loads once, and never counts the owner looking at their own page', async () => {
    expect(await recordPageView(token, { userAgent: BROWSER, now: at(10) })).toBe(true);
    expect(await recordPageView(token, { userAgent: BROWSER, now: at(20) })).toBe(false);
    expect(
      await recordPageView(token, { userAgent: BROWSER, viewerUserId: world.asha, now: at(500) }),
    ).toBe(false);
    expect((await getTrackerPitch(world.asha, world.pitchId))!.page!.viewCount).toBe(1);
  });
});

describe('LinkedIn and WhatsApp', () => {
  beforeEach(async () => {
    world = await setUpOutreachWorld();
    await sendPitch(world, NOW);
  });

  it('gives a short message with the page link and records only that the candidate clicked', async () => {
    const view = (await getTrackerPitch(world.asha, world.pitchId))!;
    expect(view.channelText).toContain(view.page!.url);
    expect(view.channelText!.length).toBeLessThan(300);
    expect(view.channelText).not.toMatch(/@|\+91/);

    await recordChannelOpened(world.asha, world.pitchId, 'linkedin');
    await recordChannelOpened(world.asha, world.pitchId, 'whatsapp');
    const { rows } = await getPool().query<{ kind: string; detail: string | null }>(
      `SELECT kind, detail FROM outreach_events WHERE kind LIKE 'opened_%' ORDER BY id`,
    );
    expect(rows).toEqual([
      { kind: 'opened_linkedin', detail: null },
      { kind: 'opened_whatsapp', detail: null },
    ]);
    // Nothing was sent anywhere by doing so.
    expect(world.mail.sent).toHaveLength(1);
  });

  it('refuses another person’s pitch and an unknown channel', async () => {
    const other = await addCandidate('other');
    await expect(recordChannelOpened(other, world.pitchId, 'linkedin')).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(
      recordChannelOpened(world.asha, world.pitchId, 'telegram' as never),
    ).rejects.toMatchObject({ code: 'validation' });
  });
});
