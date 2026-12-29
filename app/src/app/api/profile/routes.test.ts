import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FakeLlm } from '@/adapters/fakes/fake-llm';
import { closeDb } from '@/lib/db';
import type { User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';
import { getOnboardingState, parseResumeFile, submitResumeText } from '@/modules/profile/resume';
import { saveVoiceIntro } from '@/modules/profile/voice';
import { resetPorts } from '@/ports/registry';
import { fakeAudio } from '@/test/audio';
import { resetDatabase } from '@/test/db';
import { FICTIONAL_AI_RESUME, FICTIONAL_RESUME_TEXT } from '@/test/fixtures/resume';
import { makePdf } from '@/test/pdf';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';

/**
 * The session cookie is read through next/headers, which only exists inside a real
 * request, so these tests stand in for "who is signed in". The real cookie path is
 * covered by the Playwright specs.
 */
let signedIn: Pick<User, 'id' | 'kind'> | null = null;
vi.mock('@/lib/auth', () => ({
  requireRole: async (kind: string) => {
    if (!signedIn) throw errors.unauthenticated();
    if (signedIn.kind !== kind) throw errors.forbidden();
    return signedIn;
  },
}));

const { GET: getResume } = await import('./resume/[id]/route');
const { POST: postCheck } = await import('./resume/[id]/check/route');
const { POST: postResume } = await import('./resume/route');
const { GET: getStatus } = await import('./resume-status/route');
const { GET: getVoice } = await import('./voice-intro/[id]/route');
const { POST: postVoice } = await import('./voice-intro/route');

const ORIGIN = 'http://localhost:3100';
const params = (id: string | number) => ({ params: Promise.resolve({ id: String(id) }) });
const get = (path: string, headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}${path}`, { headers: { host: 'localhost:3100', ...headers } });
function post(path: string, form: FormData, origin: string | null = ORIGIN): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    body: form,
    headers: { host: 'localhost:3100', ...(origin ? { origin } : {}) },
  });
}
const file = (bytes: Uint8Array, type: string, name = 'upload') =>
  new File([bytes as Uint8Array<ArrayBuffer>], name, { type });

let llm: FakeLlm;
let asha: number;
let ravi: number;

beforeEach(async () => {
  await resetDatabase();
  ({ llm } = useTestPorts());
  asha = await createTestUser('asha');
  ravi = await createTestUser('ravi');
  signedIn = { id: asha, kind: 'candidate' };
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('GET /api/profile/resume/[id]', () => {
  it('gives the owner their file as a download', async () => {
    const { resumeFileId } = await submitResumeText(asha, FICTIONAL_RESUME_TEXT);
    const response = await getResume(get('/x'), params(resumeFileId));
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Disposition')).toBe('attachment; filename="resume.txt"');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.text()).toBe(FICTIONAL_RESUME_TEXT);
  });

  it('answers 404 to another candidate, 404 for ids that are not numbers, 401 signed out', async () => {
    const { resumeFileId } = await submitResumeText(asha, FICTIONAL_RESUME_TEXT);
    signedIn = { id: ravi, kind: 'candidate' };
    const other = await getResume(get('/x'), params(resumeFileId));
    expect(other.status).toBe(404);
    expect(await other.text()).not.toContain('Asha');
    expect((await getResume(get('/x'), params('abc'))).status).toBe(404);
    expect((await getResume(get('/x'), params('1e3'))).status).toBe(404);
    signedIn = null;
    expect((await getResume(get('/x'), params(resumeFileId))).status).toBe(401);
  });

  it('answers 403 to a hiring member', async () => {
    const { resumeFileId } = await submitResumeText(asha, FICTIONAL_RESUME_TEXT);
    signedIn = { id: await createTestUser('meera', 'hiring'), kind: 'hiring' };
    expect((await getResume(get('/x'), params(resumeFileId))).status).toBe(403);
  });
});

describe('POST /api/profile/resume/[id]/check', () => {
  const input = { fullName: 'Asha', experience: [], education: [], skills: [] };
  const progress = JSON.stringify({ answers: { headline: 'right' }, input });
  const send = (body: string, origin: string | null = ORIGIN) =>
    new Request(`${ORIGIN}/x`, {
      method: 'POST',
      body,
      headers: { host: 'localhost:3100', ...(origin ? { origin } : {}) },
    });

  it('keeps the answers of the owner only, from this site only', async () => {
    llm.script(FICTIONAL_AI_RESUME);
    const { resumeFileId } = await submitResumeText(asha, FICTIONAL_RESUME_TEXT);
    await parseResumeFile(resumeFileId);
    const id = params(resumeFileId);
    expect((await postCheck(send(progress, 'https://elsewhere.example'), id)).status).toBe(403);
    expect((await postCheck(send('{'), id)).status).toBe(400);
    signedIn = { id: ravi, kind: 'candidate' };
    expect((await postCheck(send(progress), id)).status).toBe(404);
    signedIn = null;
    expect((await postCheck(send(progress), id)).status).toBe(401);
    expect(await getOnboardingState(asha)).toMatchObject({ stage: 'review', progress: null });

    signedIn = { id: asha, kind: 'candidate' };
    expect((await postCheck(send(progress), id)).status).toBe(200);
    expect(await getOnboardingState(asha)).toMatchObject({
      progress: { answers: { headline: 'right' } },
    });
  });
});

describe('POST /api/profile/resume', () => {
  it('accepts a PDF from the signed-in candidate', async () => {
    const form = new FormData();
    form.set('file', file(makePdf(['Asha Sample']), 'application/pdf', '../../etc/passwd.pdf'));
    const response = await postResume(post('/api/profile/resume', form));
    expect(response.status).toBe(201);
    expect(await (await getStatus(get('/api/profile/resume-status'))).json()).toEqual({
      stage: 'reading',
    });
  });

  it('refuses a file that is neither PDF nor Word, a missing file, and an oversized upload', async () => {
    const form = new FormData();
    form.set('file', file(new TextEncoder().encode('hello'), 'text/plain'));
    const wrongType = await postResume(post('/api/profile/resume', form));
    expect(wrongType.status).toBe(400);
    expect(await wrongType.json()).toEqual({
      error: 'Add your resume as a PDF or a Word file (.docx), or paste the text.',
    });

    expect((await postResume(post('/api/profile/resume', new FormData()))).status).toBe(400);

    const big = new Request(`${ORIGIN}/api/profile/resume`, {
      method: 'POST',
      body: 'x',
      headers: {
        host: 'localhost:3100',
        origin: ORIGIN,
        'content-length': String(50 * 1024 * 1024),
      },
    });
    expect((await postResume(big)).status).toBe(400);
  });

  it('refuses a request from another site or with no origin, and one from nobody', async () => {
    const form = () => {
      const data = new FormData();
      data.set('file', file(makePdf(['x']), 'application/pdf'));
      return data;
    };
    expect(
      (await postResume(post('/api/profile/resume', form(), 'https://evil.example'))).status,
    ).toBe(403);
    expect((await postResume(post('/api/profile/resume', form(), null))).status).toBe(403);
    signedIn = null;
    expect((await postResume(post('/api/profile/resume', form()))).status).toBe(401);
  });
});

describe('GET /api/profile/resume-status', () => {
  it('reports only the stage, for the signed-in candidate', async () => {
    expect(await (await getStatus(get('/s'))).json()).toEqual({ stage: 'start' });
    const { resumeFileId } = await submitResumeText(asha, FICTIONAL_RESUME_TEXT);
    llm.script(FICTIONAL_AI_RESUME);
    await parseResumeFile(resumeFileId);
    const mine = await getStatus(get('/s'));
    expect(await mine.json()).toEqual({ stage: 'review' });
    expect(mine.headers.get('Cache-Control')).toBe('private, no-store');
    signedIn = { id: ravi, kind: 'candidate' };
    expect(await (await getStatus(get('/s'))).json()).toEqual({ stage: 'start' });
    signedIn = null;
    expect((await getStatus(get('/s'))).status).toBe(401);
  });
});

describe('voice intro routes', () => {
  const upload = (seconds: string, bytes = fakeAudio('webm'), type = 'audio/webm;codecs=opus') => {
    const form = new FormData();
    form.set('audio', file(bytes, type));
    form.set('durationSeconds', seconds);
    return post('/api/profile/voice-intro', form);
  };

  it('saves a recording and plays it back to its owner with the right type', async () => {
    const created = await postVoice(upload('31.4'));
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: number };
    const response = await getVoice(get('/v'), params(id));
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('audio/webm');
    expect(response.headers.get('Accept-Ranges')).toBe('bytes');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(fakeAudio('webm'));
  });

  it('serves byte ranges', async () => {
    const saved = await saveVoiceIntro(asha, {
      bytes: fakeAudio('webm'),
      contentType: 'audio/webm',
      durationSeconds: 30,
    });
    const part = await getVoice(get('/v', { range: 'bytes=0-3' }), params(saved.id));
    expect(part.status).toBe(206);
    expect(part.headers.get('Content-Range')).toBe('bytes 0-3/2048');
    expect([...new Uint8Array(await part.arrayBuffer())]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
    expect((await getVoice(get('/v', { range: 'bytes=9999-' }), params(saved.id))).status).toBe(
      416,
    );
  });

  it('answers 404 to another candidate and 401 signed out', async () => {
    const saved = await saveVoiceIntro(asha, {
      bytes: fakeAudio('webm'),
      contentType: 'audio/webm',
      durationSeconds: 30,
    });
    signedIn = { id: ravi, kind: 'candidate' };
    expect((await getVoice(get('/v'), params(saved.id))).status).toBe(404);
    signedIn = null;
    expect((await getVoice(get('/v'), params(saved.id))).status).toBe(401);
  });

  it('refuses bad uploads with a plain message', async () => {
    const short = await postVoice(upload('12'));
    expect(short.status).toBe(400);
    expect(await short.json()).toEqual({ error: 'Record at least 20 seconds.' });
    expect((await postVoice(upload('abc'))).status).toBe(400);
    expect((await postVoice(upload('30', fakeAudio('webm'), 'text/html'))).status).toBe(400);
    expect((await postVoice(post('/api/profile/voice-intro', new FormData()))).status).toBe(400);
    const elsewhere = new FormData();
    elsewhere.set('audio', file(fakeAudio('webm'), 'audio/webm'));
    elsewhere.set('durationSeconds', '30');
    expect(
      (await postVoice(post('/api/profile/voice-intro', elsewhere, 'https://evil.example'))).status,
    ).toBe(403);
  });
});
