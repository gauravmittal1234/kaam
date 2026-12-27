import { afterAll, describe, expect, it } from 'vitest';
import { closeDb } from '@/lib/db';
import type { LlmPort } from '@/ports/llm';
import { overridePorts, resetPorts } from '@/ports/registry';
import { LIVE_LLM, liveLlm } from '@/test/live-llm';
import { addKnownFacts, latestRunId, setUpPitchWorld } from '@/test/pitch';
import type { PitchDraft } from './generate';
import { getPitch, runPitchGeneration, startPitch } from './index';
import { containsQuote } from './text';

/**
 * Drafts one pitch with the real AI (how: src/test/live-llm.ts). It sees only the fictional
 * candidate and company from src/test/pitch.ts; the website is the fake reader.
 */
describe.skipIf(!LIVE_LLM)('a pitch drafted by the real model', () => {
  afterAll(async () => {
    resetPorts();
    await closeDb();
  });

  it('ends in needs review with every claim backed by a literal quote, or fails saying why', async () => {
    const world = await setUpPitchWorld();
    await addKnownFacts();
    const calls: Record<string, unknown>[] = [];
    const real = liveLlm((entry) => calls.push(entry));
    // What each checking pass said, in numbers, for the run report.
    const rounds: string[] = [];
    const watched = Object.create(real) as LlmPort;
    watched.generateStructured = async (request) => {
      const answer = await real.generateStructured(request);
      if (request.task === 'pitch.write') {
        const { idea, email } = answer as PitchDraft;
        rounds.push(`idea=${JSON.stringify(idea)} first email=${JSON.stringify(email.paragraphs)}`);
      }
      if (request.task === 'pitch.screen') rounds.push(`screen: ${JSON.stringify(answer)}`);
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
        `call ${JSON.stringify({ task: call.task, model: call.model, ms: call.ms, in: call.inputUnits, out: call.outputUnits, msg: call.msg, kind: call.kind })}`,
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
    say(`caseStudy=${JSON.stringify(caseStudy.body)}`);
    say(`claims=${JSON.stringify(pitch.counts)}`);
    for (const claim of pitch.claims) {
      say(
        `claim ${claim.number} [${claim.doc}/${claim.sourceKind}] ${JSON.stringify(claim.claim)} <= ${JSON.stringify(claim.quote)}`,
      );
    }
    // The email says what the candidate would do, not only who they are.
    expect(email.body).toMatch(/\bI(\s+would|['’]d)\b/);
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
