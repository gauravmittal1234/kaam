import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '@/lib/auth/sessions';
import { closeDb } from '@/lib/db';
import { resetPorts } from '@/ports/registry';
import { notesFrom, checkFrom } from '@/adapters/fakes/notetaker-responders';
import { resetDatabase } from '@/test/db';
import { localChunk, sha256 } from '@/test/notetaker';
import { sendPitch, setUpOutreachWorld } from '@/test/outreach';
import { useTestPorts } from '@/test/ports';
import { createTestUser } from '@/test/users';
import { GET as pdf } from '@/app/api/notetaker/page/notes/[notesId]/pdf/route';
import { PUT as putPiece } from '@/app/api/notetaker/page/sessions/[sessionId]/chunks/[track]/[seq]/route';
import { POST as finish } from '@/app/api/notetaker/page/sessions/[sessionId]/finish/route';
import { POST as postMark } from '@/app/api/notetaker/page/sessions/[sessionId]/marks/route';
import { DELETE as discard } from '@/app/api/notetaker/page/sessions/[sessionId]/route';
import { POST as create } from '@/app/api/notetaker/page/sessions/route';
import { copyAsText, copyOf } from './copy';
import {
  addMark,
  correctWords,
  deleteMark,
  getNotes,
  linkNotes,
  listAskedQuestions,
  listNotes,
  nameOthers,
  nameSpeaker,
  retrySummary,
  searchNotes,
} from './index';
import { PAGE_NOTICE_TEXT, PAGE_NOTICE_VERSION, type PageSessionRequest } from './page-contract';
import { runSummary } from './summarise';
import { chunkRows, sessionRow } from './testing';
import { runTranscription } from './transcribe';

const jar: { token?: string } = {};
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.token ? { name, value: jar.token } : undefined),
    set: () => undefined,
  }),
  headers: async () => new Headers(),
}));

const AT = '2026-12-26T10:00:00.000Z';
let asha: number;

const request = (over: Partial<PageSessionRequest> = {}): PageSessionRequest => ({
  clientSessionId: crypto.randomUUID(),
  source: 'page',
  setting: 'call',
  mode: 'everyone',
  interviewId: null,
  platform: 'other',
  consent: {
    noticeMode: 'told_participants',
    confirmedAt: AT,
    noticeVersion: PAGE_NOTICE_VERSION,
    noticeTextSha256: sha256(PAGE_NOTICE_TEXT),
    noticeCopied: false,
    micOnlyBasis: null,
  },
  employerCheck: { result: 'not_checked', overrideConfirmedAt: null },
  chunkSeconds: 30,
  startedAt: AT,
  ...over,
});
const send = (method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request('http://localhost:3100/api/notetaker/page/sessions', {
    method,
    headers: { origin: 'http://localhost:3100', host: 'localhost:3100', ...headers },
    ...(body === undefined
      ? {}
      : { body: body instanceof Uint8Array ? new Uint8Array(body) : JSON.stringify(body) }),
  });
const at = <T extends object>(params: T) => ({ params: Promise.resolve(params) });

async function signIn(userId: number) {
  jar.token = (await createSession(userId)).token;
}

/** One recording from the page, over its own routes, written up. */
async function recorded(
  over: Partial<PageSessionRequest>,
  script: Partial<Record<'tab' | 'mic', string[]>>,
): Promise<number> {
  const made = await create(send('POST', request(over)));
  expect(made.status).toBe(200);
  const { sessionId } = (await made.json()) as { sessionId: string };
  for (const [track, lines] of Object.entries(script) as ['tab' | 'mic', string[]][]) {
    const chunk = localChunk(sessionId, track, 0, lines);
    const reply = await putPiece(
      send('PUT', new Uint8Array(chunk.bytes), {
        'content-type': 'audio/webm;codecs=opus',
        'idempotency-key': `${sessionId}:${track}:0`,
        'x-chunk-start-ms': '0',
        'x-chunk-duration-ms': '30000',
        'x-chunk-sha256': sha256(new Uint8Array(chunk.bytes)),
      }),
      at({ sessionId, track, seq: '0' }),
    );
    expect(reply.status, await reply.clone().text()).toBe(200);
  }
  const ended = await finish(
    send('POST', {
      endedAt: '2026-12-26T10:30:00.000Z',
      reason: 'stopped',
      tracks: Object.keys(script).map((track) => ({ track, chunkCount: 1, lostSeqs: [] })),
    }),
    at({ sessionId }),
  );
  expect(ended.status).toBe(200);
  const [notes] = await listNotes(asha);
  const id = notes!.id;
  await runTranscription(id);
  await runSummary(id);
  return id;
}
const CALL = {
  tab: [
    '1|4|Why do you want this role?',
    '20|25|The team is six people. Next we meet on Wednesday.',
  ],
  mic: ['6|12|I ran the pricing test at Lantern Labs.'],
};

function useHearingAi() {
  const { llm } = useTestPorts();
  Object.assign(llm, { hears: true });
  llm.answer('notetaker.summary', notesFrom);
  llm.answer('notetaker.check', checkFrom());
}

beforeEach(async () => {
  await resetDatabase();
  useHearingAi();
  asha = await createTestUser('asha');
  await signIn(asha);
});
afterEach(() => {
  delete jar.token;
  resetPorts();
});
afterAll(() => closeDb());

describe('recording from a Rolish page', () => {
  it('goes from the page to notes, with a day worked out from the words', async () => {
    const id = await recorded({}, CALL);
    const notes = await getNotes(asha, id);
    expect(notes).toMatchObject({ status: 'ready', source: 'page', setting: 'call' });
    expect(notes?.points.find((point) => point.kind === 'next_step')?.dueOn).toBe('2026-12-30');
    // The sound is gone as soon as it is written down.
    expect((await chunkRows(id)).every((row) => row.storage_key === null)).toBe(true);
  });

  it('refuses another website, somebody signed out, a hiring account and a missing consent', async () => {
    const strange = await create(send('POST', request(), { origin: 'https://evil.example' }));
    expect(strange.status).toBe(401);
    const none = await create(
      send('POST', request({ consent: { ...request().consent, noticeMode: 'mic_only' } })),
    );
    expect(none.status).toBeGreaterThanOrEqual(400);
    await signIn(await createTestUser('priya', 'hiring'));
    expect((await create(send('POST', request()))).status).toBe(401);
    delete jar.token;
    expect((await create(send('POST', request()))).status).toBe(401);
    expect(await listNotes(asha)).toEqual([]);
  });

  it('takes the other side only where they were told: a room has one track', async () => {
    const room = await create(send('POST', request({ setting: 'room' })));
    const { sessionId } = (await room.json()) as { sessionId: string };
    const chunk = localChunk(sessionId, 'tab', 0, ['1|2|Hello.']);
    const reply = await putPiece(
      send('PUT', new Uint8Array(chunk.bytes), {
        'content-type': 'audio/webm;codecs=opus',
        'idempotency-key': `${sessionId}:tab:0`,
        'x-chunk-start-ms': '0',
        'x-chunk-duration-ms': '30000',
        'x-chunk-sha256': sha256(new Uint8Array(chunk.bytes)),
      }),
      at({ sessionId, track: 'tab', seq: '0' }),
    );
    expect(reply.status).toBeGreaterThanOrEqual(400);
  });

  it('keeps notes typed during the call, once each, and throws all of it away on request', async () => {
    const made = await create(send('POST', request()));
    const { sessionId } = (await made.json()) as { sessionId: string };
    const mark = { clientMarkId: crypto.randomUUID(), atMs: 4000, text: 'Ask about travel' };
    for (let i = 0; i < 2; i += 1) {
      expect((await postMark(send('POST', mark), at({ sessionId }))).status).toBe(200);
    }
    const [notes] = await listNotes(asha);
    expect((await getNotes(asha, notes!.id))?.marks).toMatchObject([
      { atMs: 4000, text: 'Ask about travel' },
    ]);
    const ravi = await createTestUser('ravi');
    await signIn(ravi);
    expect((await postMark(send('POST', mark), at({ sessionId }))).status).toBe(404);
    expect((await discard(send('DELETE'), at({ sessionId }))).status).toBeGreaterThanOrEqual(400);
    await signIn(asha);
    expect((await discard(send('DELETE'), at({ sessionId }))).status).toBe(200);
    expect(await listNotes(asha)).toEqual([]);
  });
});

describe('putting notes right', () => {
  it('names nobody in a room until the person does, and writes the notes again', async () => {
    const id = await recorded(
      { setting: 'room' },
      { mic: ['1|4|Why do you want this role?', '6|12|I ran the pricing test.'] },
    );
    const before = await getNotes(asha, id);
    const turns = before!.transcript.filter((entry) => entry.type === 'turn');
    expect(turns.map((turn) => turn.speaker)).toEqual(['Someone', 'Someone']);
    const parts = turns.flatMap((turn) => turn.parts ?? []);
    await nameSpeaker(asha, id, [parts[0]!.id], { side: 'others', name: 'Neha' });
    await nameSpeaker(asha, id, [parts[1]!.id], { side: 'you', name: null });
    await correctWords(asha, id, [{ id: parts[1]!.id, text: 'I ran the hiring test.' }]);
    const after = await getNotes(asha, id);
    expect(after?.isEdited).toBe(true);
    expect(copyAsText(copyOf(after!, ['words']))).toContain('Neha: Why do you want this role?');
    expect(copyAsText(copyOf(after!, ['words']))).toContain('You: I ran the hiring test.');
    await retrySummary(asha, id);
    await runSummary(id);
    const again = await getNotes(asha, id);
    expect(again?.isEdited).toBe(false);
    expect(again?.points[0]?.answer?.text).toContain('hiring test');
  });

  it('is only ever for the person whose notes they are', async () => {
    const id = await recorded({}, CALL);
    const notes = await getNotes(asha, id);
    const part = notes!.transcript.flatMap((e) => (e.type === 'turn' ? (e.parts ?? []) : []))[0]!;
    const ravi = await createTestUser('ravi');
    const tries = [
      () => correctWords(ravi, id, [{ id: part.id, text: 'Changed.' }]),
      () => nameSpeaker(ravi, id, [part.id], { side: 'you', name: null }),
      () => nameOthers(ravi, id, 'Somebody'),
      () => addMark(ravi, id, { clientMarkId: crypto.randomUUID(), atMs: null, text: 'Mine' }),
      () => linkNotes(ravi, id, null),
    ];
    for (const attempt of tries)
      await expect(attempt()).rejects.toMatchObject({ code: 'not_found' });
    expect(await searchNotes(ravi, 'pricing')).toEqual([]);
    expect(await listAskedQuestions(ravi)).toEqual([]);
    await signIn(ravi);
    const file = await pdf(send('GET'), at({ notesId: String(id) }));
    expect(file.status).toBe(404);
    expect((await getNotes(asha, id))?.isEdited).toBe(false);
  });

  it('finds a word in what was said, in the notes and in their own notes', async () => {
    const id = await recorded({}, CALL);
    await addMark(asha, id, { clientMarkId: crypto.randomUUID(), atMs: null, text: '50% travel' });
    expect((await searchNotes(asha, 'PRICING'))[0]?.places.length).toBeGreaterThan(0);
    // A sign that means "anything" to the database is only a letter here.
    expect((await searchNotes(asha, '0% tr'))[0]?.places).toMatchObject([{ source: 'mark' }]);
    expect(await searchNotes(asha, 'x%y')).toEqual([]);
    const [mark] = (await getNotes(asha, id))!.marks;
    await deleteMark(asha, id, mark!.id);
    expect((await getNotes(asha, id))?.marks).toEqual([]);
  });

  it('can be put with an interview, whose next round then knows the questions', async () => {
    const world = await setUpOutreachWorld();
    useHearingAi();
    asha = world.asha;
    await signIn(asha);
    const { pitchId } = world;
    await sendPitch(world);
    const id = await recorded({}, CALL);
    await linkNotes(asha, id, `int_${pitchId}`);
    expect((await sessionRow(id)).pitch_id).toBe(pitchId);
    expect(await listAskedQuestions(asha)).toMatchObject([
      { sessionId: id, text: 'Why do you want this role?', pitchId },
    ]);
    await expect(linkNotes(asha, id, 'int_999999')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('gives a copy as a PDF with the parts that were picked', async () => {
    const id = await recorded({}, CALL);
    const url = `http://localhost:3100/api/notetaker/page/notes/${id}/pdf`;
    const file = await pdf(
      new Request(`${url}?part=summary&part=words`),
      at({ notesId: String(id) }),
    );
    expect(file.headers.get('content-type')).toBe('application/pdf');
    expect(
      Buffer.from(await file.arrayBuffer())
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-');
    expect((await pdf(new Request(url), at({ notesId: String(id) }))).status).toBe(400);
  });
});
