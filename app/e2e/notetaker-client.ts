import { createHash, randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import {
  CHUNK_MIME,
  chunkPath,
  idempotencyKey,
  NOTICE_TEXT,
  PATHS,
  type Interview,
  type Track,
} from '../src/modules/notetaker/contract';

/**
 * A connected browser without the browser: plain calls to the API, sending made-up
 * recordings. (The extension's own client is run against the server in
 * `src/modules/notetaker/api.test.ts`, and the whole extension in `e2e-extension/`.) The
 * fake AI "hears" the lines written into them (`src/adapters/fakes/notetaker-responders.ts`).
 */
export type Script = Partial<Record<Track, (string[] | null)[]>>;

export const TALK: Script = {
  tab: [
    [
      '1|4|Thanks for joining. Why do you want this role?',
      '20|25|The team is six people in Pune, and they ship every week.',
    ],
    ['12|17|Next we do a case round on Friday.'],
  ],
  mic: [
    ['6|14|I ran the pricing test at Lantern Labs, and I want to do that work for checkout.'],
    ['19|23|I will send you the case study tonight.'],
    // The third piece never arrives.
    null,
  ],
};

export class Client {
  constructor(
    private readonly origin: string,
    private readonly token: string | null,
  ) {}

  async send(method: string, path: string, body?: BodyInit, headers = {}): Promise<Response> {
    return fetch(this.origin + path, {
      method,
      body,
      headers: { ...(this.token ? { authorization: `Bearer ${this.token}` } : {}), ...headers },
    });
  }

  /** Send JSON, or bytes with their own headers, and expect it to be taken. */
  async call<T>(
    method: string,
    path: string,
    body?: object | Uint8Array,
    headers = {},
  ): Promise<T> {
    const response =
      body instanceof Uint8Array
        ? await this.send(method, path, new Blob([new Uint8Array(body)]), headers)
        : await this.send(method, path, body && JSON.stringify(body), {
            'content-type': 'application/json',
          });
    expect(response.status, `${method} ${path}`).toBe(200);
    return (await response.json()) as T;
  }

  async listInterviews(): Promise<Interview[]> {
    return (await this.call<{ interviews: Interview[] }>('GET', PATHS.interviews)).interviews;
  }
}

/** Get a code on the connect page, as a person would, and use it from "the extension". */
export async function connectBrowser(
  page: Page,
  baseURL: string,
  deviceLabel = 'Chrome on Mac',
): Promise<Client> {
  await page.goto('/notetaker/connect');
  await page.getByRole('button', { name: 'Get a code' }).click();
  const code = (await page.getByTestId('pairing-code').innerText()).trim();
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
  const origin = new URL(baseURL).origin;
  const { token } = await new Client(origin, null).call<{ token: string }>('POST', PATHS.pair, {
    code,
    deviceLabel,
  });
  await expect(page.getByTestId('browser-row')).toContainText(deviceLabel);
  return new Client(origin, token);
}

export async function sendRecording(
  api: Client,
  options: { interview?: Interview; script?: Script; finish?: boolean } = {},
): Promise<string> {
  const { interview, script = TALK, finish = true } = options;
  const isEveryone = script.tab !== undefined;
  const now = new Date().toISOString();
  const { sessionId } = await api.call<{ sessionId: string }>('POST', PATHS.sessions, {
    clientSessionId: randomUUID(),
    interviewId: interview?.id ?? null,
    mode: isEveryone ? 'everyone' : 'mic_only',
    tracks: isEveryone ? ['tab', 'mic'] : ['mic'],
    consent: {
      noticeMode: isEveryone ? 'told_participants' : 'mic_only',
      confirmedAt: now,
      noticeVersion: 1,
      noticeTextSha256: createHash('sha256').update(NOTICE_TEXT).digest('hex'),
      noticeCopied: isEveryone,
      micOnlyBasis: isEveryone ? null : 'headphones',
    },
    employerCheck: {
      result: interview ? 'no_known_rule' : 'not_checked',
      overrideConfirmedAt: null,
    },
    platform: 'meet',
    mimeType: CHUNK_MIME,
    startedAt: now,
    chunkSeconds: 30,
    extensionVersion: '0.0.0',
  });
  const tracks = Object.entries(script) as [Track, (string[] | null)[]][];
  for (const [track, pieces] of tracks) {
    for (const [seq, lines] of pieces.entries()) {
      if (!lines) continue;
      const bytes = new Uint8Array([
        ...[0x1a, 0x45, 0xdf, 0xa3],
        ...new TextEncoder().encode(lines.join('\n')),
      ]);
      await api.call('PUT', chunkPath(sessionId, track, seq), bytes, {
        'content-type': CHUNK_MIME,
        'idempotency-key': idempotencyKey(sessionId, track, seq),
        'x-chunk-sha256': createHash('sha256').update(bytes).digest('hex'),
        'x-chunk-start-ms': String(seq * 30_000),
        'x-chunk-duration-ms': '30000',
      });
    }
  }
  if (finish) {
    await api.call('POST', `${PATHS.sessions}/${sessionId}/finish`, {
      endedAt: new Date().toISOString(),
      reason: 'stopped',
      tracks: tracks.map(([track, pieces]) => ({
        track,
        chunkCount: pieces.length,
        lostSeqs: [],
      })),
    });
  }
  return sessionId.replace('ses_', '');
}
