import { getPool } from '@/lib/db';
import { localChunk, sessionRequest } from '@/test/notetaker';
import type { CreateSessionRequest, Track } from './contract';
import { storeChunk } from './chunks';
import { createRecording, finishRecording, sessionIdFrom } from './sessions';

/** Test helpers: make a recording the way the extension does, without the HTTP layer. */

export type Script = Partial<Record<Track, (string[] | null)[]>>;

/** The two sides of a short, made-up interview. */
export const TALK: Script = {
  tab: [
    ['1|4|Thanks for joining. Why do you want this role?', '20|25|The team is six people in Pune.'],
    ['5|9|Next we do a case round on Friday.'],
  ],
  mic: [
    ['6|12|I ran the pricing test at Lantern Labs.'],
    ['12|15|I will send you the case study.'],
  ],
};

/** Record without finishing. `null` in a script is a piece that never arrives. */
export async function record(
  userId: number,
  script: Script = TALK,
  request: CreateSessionRequest = sessionRequest(),
): Promise<number> {
  const { sessionId } = await createRecording(userId, request);
  const id = sessionIdFrom(sessionId);
  for (const [track, pieces] of Object.entries(script) as [Track, (string[] | null)[]][]) {
    for (const [seq, lines] of pieces.entries()) {
      if (!lines) continue;
      const chunk = localChunk(sessionId, track, seq, lines);
      await storeChunk(userId, id, chunk, new Uint8Array(chunk.bytes));
    }
  }
  return id;
}

export async function recordAndFinish(
  userId: number,
  script: Script = TALK,
  request?: CreateSessionRequest,
): Promise<number> {
  const id = await record(userId, script, request);
  await finishRecording(userId, id, {
    endedAt: '2026-12-26T10:30:00.000Z',
    reason: 'stopped',
    tracks: (Object.entries(script) as [Track, unknown[]][]).map(([track, pieces]) => ({
      track,
      chunkCount: pieces.length,
      lostSeqs: [],
    })),
  });
  return id;
}

export async function sessionRow(id: number) {
  const { rows } = await getPool().query('SELECT * FROM notetaker_sessions WHERE id = $1', [id]);
  return rows[0];
}
export async function chunkRows(id: number) {
  const { rows } = await getPool().query(
    `SELECT track, seq, status, failure, storage_key, attempt_count FROM notetaker_chunks
     WHERE notetaker_session_id = $1 ORDER BY track DESC, seq`,
    [id],
  );
  return rows;
}
export async function jobsOf(kind: string) {
  const { rows } = await getPool().query(
    `SELECT payload FROM jobs WHERE kind = $1 AND status = 'queued' ORDER BY id`,
    [kind],
  );
  return rows.map((row) => row.payload);
}
