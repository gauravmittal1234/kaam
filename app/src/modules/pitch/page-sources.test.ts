import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getPool } from '@/lib/db';
import { getTrackerPitch, setPageEnabled } from '@/modules/outreach';
import { resetPorts } from '@/ports/registry';
import { sendPitch, setUpOutreachWorld, type OutreachWorld } from '@/test/outreach';
import { getPageSources } from './page-sources';

let world: OutreachWorld;

beforeEach(async () => {
  world = await setUpOutreachWorld();
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

/** Sent from a screen that said the page shows where its facts were read, or from an older one. */
async function sentToken(sourcesNoticeShown = true): Promise<string> {
  await sendPitch(world, new Date(), { sourcesNoticeShown });
  const { rows } = await getPool().query<{ page_token: string }>(
    'SELECT page_token FROM pitch_outreach WHERE pitch_id = $1',
    [world.pitchId],
  );
  return rows[0]!.page_token;
}

/** One more claim beside the first sentence of the case study, from any source. */
async function addClaim(kind: string, url: string | null, quote: string): Promise<void> {
  const { rowCount } = await getPool().query(
    `INSERT INTO pitch_claims (pitch_id, document_version_id, sentence, claim, status, source_kind, source_label, source_url, quote)
     SELECT c.pitch_id, c.document_version_id, c.sentence, c.claim, 'supported', $2, 'A source', $3, $4
       FROM pitch_claims c JOIN pitch_document_versions d ON d.id = c.document_version_id
      WHERE c.pitch_id = $1 AND d.kind = 'case_study' LIMIT 1`,
    [world.pitchId, kind, url, quote],
  );
  expect(rowCount).toBe(1);
}

describe('the sources beside a public case study', () => {
  it('are shown when the screen it was sent from said so, each beside a sentence of the page', async () => {
    const token = await sentToken();
    const sources = await getPageSources(token);
    expect(sources.length).toBeGreaterThan(0);
    const { rows } = await getPool().query<{ body: string }>(
      'SELECT page_case_study_body AS body FROM pitch_outreach WHERE page_token = $1',
      [token],
    );
    for (const source of sources) expect(rows[0]!.body).toContain(source.sentence);
    expect((await getTrackerPitch(world.asha, world.pitchId))!.page).toMatchObject({
      areSourcesShown: true,
    });
  });

  it('are not shown on a page whose sender was never told of them', async () => {
    const token = await sentToken(false);
    expect(await getPageSources(token)).toEqual([]);
    expect((await getTrackerPitch(world.asha, world.pitchId))!.page).toMatchObject({
      areSourcesShown: false,
    });
  });

  it('are not shown on a page made before Rolish kept what the sender was told', async () => {
    const token = await sentToken();
    // As the migration leaves every page that was already there.
    await getPool().query(
      'UPDATE pitch_outreach SET are_sources_shown = DEFAULT WHERE pitch_id = $1',
      [world.pitchId],
    );
    expect(await getPageSources(token)).toEqual([]);
  });

  it('quote only the job post and the company’s own site, whatever else backs a sentence', async () => {
    await addClaim('profile', null, 'From the profile');
    await addClaim('company_facts', null, 'From the facts on file');
    await addClaim('web_page', 'https://news.example/tidewater', 'From a news site');
    await addClaim('web_page', 'https://nottidewater.example/', 'From a site with a like name');
    await addClaim('web_page', 'https://blog.tidewater.example/post', 'From the company blog');
    await addClaim('job_post', 'https://jobs.example/1', 'From the job post');
    const quotes = (await getPageSources(await sentToken())).map((source) => source.quote);
    expect(quotes).toContain('From the company blog');
    expect(quotes).toContain('From the job post');
    for (const quote of [
      'From the profile',
      'From the facts on file',
      'From a news site',
      'From a site with a like name',
    ]) {
      expect(quotes).not.toContain(quote);
    }
  });

  it('are none when nothing was backed', async () => {
    const token = await sentToken();
    await getPool().query(
      "UPDATE pitch_claims SET status = 'not_supported', quote = NULL WHERE pitch_id = $1",
      [world.pitchId],
    );
    expect(await getPageSources(token)).toEqual([]);
  });

  it('are none for other words, for a page that is off, or for an unknown address', async () => {
    const token = await sentToken();
    expect(await getPageSources('x'.repeat(43))).toEqual([]);
    await setPageEnabled(world.asha, world.pitchId, false);
    expect(await getPageSources(token)).toEqual([]);
    await setPageEnabled(world.asha, world.pitchId, true);
    expect(await getPageSources(token)).not.toEqual([]);
    await getPool().query(
      "UPDATE pitch_outreach SET page_case_study_body = 'Other words.' WHERE pitch_id = $1",
      [world.pitchId],
    );
    expect(await getPageSources(token)).toEqual([]);
  });
});
