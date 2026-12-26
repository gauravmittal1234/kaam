import { afterAll, describe, expect, it } from 'vitest';
import { GeminiLlm } from '@/adapters/llm/gemini';
import { getConfig } from '@/lib/config';
import { closeDb } from '@/lib/db';
import { createLogger } from '@/lib/logger';
import { overridePorts, resetPorts } from '@/ports/registry';
import { latestRunId, setUpPitchWorld } from '@/test/pitch';
import { getPitch, runPitchGeneration, startPitch } from './index';
import { containsQuote } from './text';

/**
 * Drafts one pitch with the real Gemini service. Skipped unless LIVE_LLM=1:
 *
 *   LIVE_LLM=1 npx vitest run src/modules/pitch/pitch.live.test.ts
 *
 * Needs GEMINI_API_KEY in the root .env. Sends only the fictional candidate, the
 * fictional company and its made-up website from src/test/pitch.ts; the website is the
 * fake reader, so nothing but Gemini is called. Costs a few rupees per run.
 */
const live = process.env.LIVE_LLM === '1';

describe.skipIf(!live)('a pitch drafted by the real model', () => {
  afterAll(async () => {
    resetPorts();
    await closeDb();
  });

  it('ends in needs review with every claim backed by a literal quote, or fails saying why', async () => {
    const world = await setUpPitchWorld();
    const config = getConfig();
    if (!config.geminiApiKey) throw new Error('GEMINI_API_KEY is not set.');
    const calls: Record<string, unknown>[] = [];
    const gemini = new GeminiLlm({
      apiKey: config.geminiApiKey,
      fastModel: config.gemini.fastModel,
      qualityModel: config.gemini.qualityModel,
      timeoutMs: 180_000,
      logger: createLogger({
        level: 'info',
        secretValues: [config.geminiApiKey],
        write: (line) => calls.push(JSON.parse(line) as Record<string, unknown>),
      }),
    });
    // What each checking pass said, in numbers, for the run report.
    const rounds: string[] = [];
    const watched = Object.create(gemini) as GeminiLlm;
    watched.generateStructured = async (request) => {
      const answer = await gemini.generateStructured(request);
      if (request.task === 'pitch.claims') {
        const { sentences } = answer as { sentences: { claims: { sourceId: string }[] }[] };
        const ids = sentences.flatMap((item) => item.claims.map((claim) => claim.sourceId));
        rounds.push(
          `claims: sentences=${sentences.length} claims=${ids.length} sources=${JSON.stringify([...new Set(ids)])}`,
        );
      }
      if (request.task === 'pitch.verify') {
        const { verdicts } = answer as { verdicts: { supported: boolean }[] };
        rounds.push(
          `verify: pairs=${verdicts.length} supported=${verdicts.filter((item) => item.supported).length}`,
        );
      }
      return answer;
    };
    overridePorts({ llm: watched });

    const { pitchId } = await startPitch(world.asha, world.roleId);
    const started = Date.now();
    await runPitchGeneration(pitchId, await latestRunId(pitchId));
    const pitch = (await getPitch(world.asha, pitchId))!;

    const say = (text: string) => process.stdout.write(`live pitch: ${text}\n`);
    say(
      `status=${pitch.status} seconds=${Math.round((Date.now() - started) / 1000)} calls=${calls.length}`,
    );
    for (const call of calls) {
      say(
        `call ${JSON.stringify({ task: call.task, model: call.model, ms: call.ms, msg: call.msg, kind: call.kind })}`,
      );
    }
    for (const round of rounds) say(round);
    if (pitch.status === 'failed') {
      say(`failure=${pitch.failure}`);
      // An honest failure: nothing unchecked was kept.
      expect(pitch.documents).toBeNull();
      return;
    }
    expect(pitch.status).toBe('needs_review');
    const { email, caseStudy, resume } = pitch.documents!;
    say(`subject=${JSON.stringify(email.title)}`);
    say(`email=${JSON.stringify(email.body)}`);
    say(`caseStudyTitle=${JSON.stringify(caseStudy.title)} chars=${caseStudy.body.length}`);
    say(`claims=${JSON.stringify(pitch.counts)}`);
    for (const claim of pitch.claims) {
      say(
        `claim ${claim.number} [${claim.doc}/${claim.sourceKind}] ${JSON.stringify(claim.claim)} <= ${JSON.stringify(claim.quote)}`,
      );
    }
    expect(pitch.counts.flagged).toBe(0);
    expect(pitch.counts.notChecked).toBe(0);
    expect(pitch.claims.length).toBeGreaterThan(0);
    expect(pitch.claims.every((claim) => claim.status === 'supported' && claim.quote)).toBe(true);
    // The model was never given the candidate's name, yet the email is signed with it.
    expect(email.body.endsWith('Asha Sample')).toBe(true);
    expect(resume.body).toContain('Lantern Labs (fictional)');
    expect(containsQuote(resume.body, 'Paperboat Systems (fictional)')).toBe(true);
  }, 600_000);
});
