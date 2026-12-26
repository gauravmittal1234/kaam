import { describe, expect, it } from 'vitest';
import { buildConsentRecord, checkGate, noticeHash, type GateInput } from '../src/consent';
import { NOTICE_TEXT, NOTICE_VERSION } from '../src/contract';

const base: GateInput = {
  mode: 'everyone',
  toldParticipants: false,
  wearsHeadphones: false,
  employerPolicy: 'no_known_rule',
  employerOverride: false,
  micPermission: 'granted',
};

describe('consent gate', () => {
  it('blocks when nothing is ticked', () => {
    expect(checkGate(base)).toEqual({ allowed: false, reason: 'tell_participants' });
  });
  it('allows once the candidate says the others were told', () => {
    expect(checkGate({ ...base, toldParticipants: true })).toEqual({ allowed: true });
  });
  it('blocks microphone-only until the others cannot be heard, or were told', () => {
    const mic = { ...base, mode: 'mic_only' as const };
    expect(checkGate(mic)).toEqual({ allowed: false, reason: 'headphones_or_tell' });
    expect(checkGate({ ...mic, wearsHeadphones: true })).toEqual({ allowed: true });
    expect(checkGate({ ...mic, toldParticipants: true })).toEqual({ allowed: true });
  });
  it('never takes headphones for telling the others when everyone is recorded', () => {
    expect(checkGate({ ...base, wearsHeadphones: true })).toEqual({
      allowed: false,
      reason: 'tell_participants',
    });
  });
  it('blocks a forbidding employer until the override is ticked, in both modes', () => {
    const forbids = { ...base, toldParticipants: true, employerPolicy: 'forbids' as const };
    expect(checkGate(forbids)).toEqual({ allowed: false, reason: 'employer_override' });
    expect(checkGate({ ...forbids, mode: 'mic_only' })).toEqual({
      allowed: false,
      reason: 'employer_override',
    });
    expect(checkGate({ ...forbids, employerOverride: true })).toEqual({ allowed: true });
  });
  it('does not block when the employer could not be checked', () => {
    expect(checkGate({ ...base, toldParticipants: true, employerPolicy: 'not_checked' })).toEqual({
      allowed: true,
    });
  });
  it('blocks until the microphone is allowed', () => {
    expect(checkGate({ ...base, toldParticipants: true, micPermission: 'prompt' })).toEqual({
      allowed: false,
      reason: 'microphone',
    });
  });
});

describe('consent record', () => {
  it('hashes the notice text with SHA-256', async () => {
    expect(await noticeHash()).toMatch(/^[0-9a-f]{64}$/);
    expect(await noticeHash()).toBe(await noticeHash());
    expect(await noticeHash('other')).not.toBe(await noticeHash(NOTICE_TEXT));
  });
  it('records mode, time, version, hash and whether the line was copied', async () => {
    const now = new Date('2026-12-26T10:00:00.000Z');
    const rec = await buildConsentRecord(
      { ...base, toldParticipants: true },
      { noticeCopied: true, now },
    );
    expect(rec).toEqual({
      noticeMode: 'told_participants',
      confirmedAt: '2026-12-26T10:00:00.000Z',
      noticeVersion: NOTICE_VERSION,
      noticeTextSha256: await noticeHash(),
      noticeCopied: true,
      micOnlyBasis: null,
    });
  });
  it('records microphone-only as its own mode, with what it rests on', async () => {
    const record = (over: Partial<GateInput>) =>
      buildConsentRecord(
        { ...base, mode: 'mic_only', ...over },
        { noticeCopied: false, now: new Date() },
      );
    expect(await record({ wearsHeadphones: true })).toMatchObject({
      noticeMode: 'mic_only',
      micOnlyBasis: 'headphones',
    });
    expect(await record({ wearsHeadphones: true, toldParticipants: true })).toMatchObject({
      micOnlyBasis: 'told_participants',
    });
  });
  it('refuses to build a record when the gate is closed', async () => {
    await expect(
      buildConsentRecord(base, { noticeCopied: false, now: new Date() }),
    ).rejects.toThrow(/consent/i);
  });
});
