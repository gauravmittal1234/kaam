import sharp from 'sharp';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@/lib/db/schema';
import { closeDb, getPool } from '@/lib/db';
import { errors } from '@/lib/errors';
import { writeZip } from '@/lib/zip';
import { publishWebPage, saveResumeSettings, takeDownWebPage } from '@/modules/resumes';
import { newStory, NO_SHOWCASE } from '@/modules/resumes/showcase';
import { DEFAULT_SETTINGS, NO_CONTACT } from '@/modules/resumes/types';
import { resetPorts } from '@/ports/registry';
import { draftedPitch, setUpPitchWorld, type PitchWorld } from '@/test/pitch';
import { createTestUser } from '@/test/users';

/** Who is signed in is stood in for, as in the other route tests; the browser tests do the rest. */
let signedIn: Pick<User, 'id' | 'kind'> | null = null;
vi.mock('@/lib/auth', () => ({
  requireRole: async (kind: string) => {
    if (!signedIn) throw errors.unauthenticated();
    if (signedIn.kind !== kind) throw errors.forbidden();
    return signedIn;
  },
}));

const { GET: getFile } = await import('./[kind]/route');
const { GET: getPitchFile } = await import('../pitches/[id]/files/[name]/route');
const { POST: postLinkedIn } = await import('../profile/linkedin/route');
const { GET: getPage } = await import('@/app/(public)/r/[address]/route');
const { GET: getPagePdf } = await import('@/app/(public)/r/[address]/resume.pdf/route');

const { POST: postPhoto, GET: getPhoto, DELETE: dropPhoto } = await import('./photo/web/route');
const { GET: getPagePhoto } = await import('@/app/(public)/r/[address]/photo/route');

const { POST: postPicture } = await import('./pictures/route');
const { GET: getPicture, DELETE: dropPicture } = await import('./pictures/[picture]/route');
const { GET: getPagePicture } = await import('@/app/(public)/r/[address]/pictures/[picture]/route');

const ORIGIN = 'http://localhost:3100';
const request = (path: string) => new Request(`${ORIGIN}${path}`, { headers: { 'x-nonce': 'n0' } });
const file = (kind: string) =>
  getFile(request(`/api/resume/${kind}`), { params: Promise.resolve({ kind }) });
const pitchFile = (id: number | string, name: string) =>
  getPitchFile(request(`/api/pitches/${id}/files/${name}`), {
    params: Promise.resolve({ id: String(id), name }),
  });
const page = (address: string) =>
  getPage(request(`/r/${address}`), { params: Promise.resolve({ address }) });
const pagePdf = (address: string) =>
  getPagePdf(request(`/r/${address}/resume.pdf`), { params: Promise.resolve({ address }) });
const start = async (response: Response) =>
  new TextDecoder('latin1').decode((await response.arrayBuffer()).slice(0, 4));

let world: PitchWorld;
let ben: number;
beforeEach(async () => {
  world = await setUpPitchWorld();
  ben = await createTestUser('ben');
  signedIn = { id: world.asha, kind: 'candidate' };
});
afterEach(() => resetPorts());
afterAll(() => closeDb());

describe('a person’s own files', () => {
  it('come in three kinds, under their name, and are never kept on the way', async () => {
    for (const [kind, type, magic] of [
      ['pdf', 'application/pdf', '%PDF'],
      ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'PK'],
      ['txt', 'text/plain; charset=utf-8', 'Asha'],
    ] as const) {
      const response = await file(kind);
      expect(response.status).toBe(200);
      expect(response.headers.get('Content-Type')).toBe(type);
      expect(response.headers.get('Cache-Control')).toBe('private, no-store');
      expect(response.headers.get('Content-Disposition')).toContain(
        `attachment; filename="Asha Sample - Resume.${kind}"`,
      );
      expect((await start(response)).startsWith(magic)).toBe(true);
    }
  });

  it('are for a signed-in candidate with a profile', async () => {
    expect((await file('exe')).status).toBe(404);
    signedIn = { id: ben, kind: 'candidate' };
    expect((await file('pdf')).status).toBe(404);
    signedIn = null;
    expect((await file('pdf')).status).toBe(401);
    signedIn = { id: ben, kind: 'hiring' };
    expect((await file('pdf')).status).toBe(403);
  });
});

describe('the files of a pitch', () => {
  it('are the owner’s, and for anyone else do not exist', async () => {
    const pitchId = await draftedPitch(world);
    for (const [name, magic] of [
      ['resume.pdf', '%PDF'],
      ['resume.docx', 'PK'],
      ['case-study.pdf', '%PDF'],
    ] as const) {
      const response = await pitchFile(pitchId, name);
      expect(response.status, name).toBe(200);
      expect((await start(response)).startsWith(magic), name).toBe(true);
    }
    for (const name of ['resume.txt', 'toString', '__proto__']) {
      expect((await pitchFile(pitchId, name)).status, name).toBe(404);
    }
    signedIn = { id: ben, kind: 'candidate' };
    const theirs = await pitchFile(pitchId, 'resume.pdf');
    const none = await pitchFile(999_999, 'resume.pdf');
    expect([theirs.status, none.status]).toEqual([404, 404]);
    expect(await theirs.text()).toBe(await none.text());
  });
});

describe('a LinkedIn export', () => {
  const post = (files: Uint8Array[], origin = ORIGIN) => {
    const form = new FormData();
    for (const bytes of files)
      form.append('file', new File([bytes as Uint8Array<ArrayBuffer>], 'x'));
    return postLinkedIn(
      new Request(`${ORIGIN}/api/profile/linkedin`, {
        method: 'POST',
        body: form,
        headers: { host: 'localhost:3100', origin },
      }),
    );
  };
  const zip = new Uint8Array(writeZip([{ name: 'Skills.csv', content: 'Name\nSQL' }]));

  it('is taken from the person themselves, from our own page only', async () => {
    expect((await post([zip])).status).toBe(201);
    const { rows } = await getPool().query(
      `SELECT user_id FROM resume_files WHERE source = 'linkedin'`,
    );
    expect(rows).toEqual([{ user_id: world.asha }]);
    expect((await post([zip], 'https://evil.example')).status).toBe(403);
    expect((await post([zip, zip, zip, zip, zip])).status).toBe(400);
    expect((await post([])).status).toBe(400);
    signedIn = null;
    expect((await post([zip])).status).toBe(401);
  });
});

describe('the page on the web', () => {
  const publish = (change: object = {}) =>
    publishWebPage(world.asha, {
      address: 'asha-sample',
      contact: NO_CONTACT,
      isUnreachable: true,
      isListed: false,
      ...change,
    });

  it('is one plain document with our one script, closed to search engines', async () => {
    await publish();
    signedIn = null;
    const response = await page('Asha-Sample');
    expect(response.status).toBe(200);
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow, noarchive');
    expect(response.headers.get('Set-Cookie')).toBeNull();
    const html = await response.text();
    expect(html).toMatch(/^<!DOCTYPE html><html lang="en-IN">/);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('<style nonce="n0">');
    expect(html).toContain('href="http://localhost:3100/r/asha-sample/resume.pdf"');
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).toContain('<script nonce="n0">');
    expect(html).not.toMatch(/style="|<img|<iframe|https?:\/\/(?!localhost:3100)/);
    expect(html).not.toMatch(/42,00,000|4200000|notice/i);
    const pdf = await pagePdf('asha-sample');
    expect(await start(pdf)).toBe('%PDF');
    expect(pdf.headers.get('X-Robots-Tag')).toContain('noindex');
  });

  it('opens to search engines when its owner says so', async () => {
    await publish({ isListed: true });
    expect((await page('asha-sample')).headers.has('X-Robots-Tag')).toBe(false);
  });

  it('writes whatever a person typed as text', async () => {
    await getPool().query(
      `UPDATE candidate_profiles SET headline = '<script>alert(1)</script>"' WHERE user_id = $1`,
      [world.asha],
    );
    await saveResumeSettings(world.asha, {
      ...DEFAULT_SETTINGS,
      contact: { ...DEFAULT_SETTINGS.contact, links: ['https://x.example/"><script>'] },
    });
    await publish({ contact: { ...NO_CONTACT, links: true } });
    const html = await (await page('asha-sample')).text();
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).not.toContain('alert(1)</script>');
  });

  it('answers the same for every reason there is nothing to see', async () => {
    const nobody = await page('nobody-here');
    const expected = await nobody.text();
    expect(nobody.status).toBe(404);
    const headers = JSON.stringify([...nobody.headers]);
    const same = async (address: string) => {
      const answer = await page(address);
      expect([answer.status, await answer.text(), JSON.stringify([...answer.headers])]).toEqual([
        404,
        expected,
        headers,
      ]);
      expect((await pagePdf(address)).status).toBe(404);
    };
    await publish();
    await takeDownWebPage(world.asha);
    await same('asha-sample');
    await publish({ address: 'asha-two' });
    await same('asha-sample');
    await getPool().query('UPDATE users SET deleted_at = now() WHERE id = $1', [world.asha]);
    await same('asha-two');
    await same('../admin');
    await same('admin');
  });
});

describe('the photo on a web resume', () => {
  const post = async (fields: object, origin = ORIGIN) => {
    const body = new FormData();
    const image = await sharp({
      create: { width: 400, height: 400, channels: 3, background: '#224466' },
    })
      .png()
      .toBuffer();
    body.set('photo', new File([new Uint8Array(image)], 'me.png', { type: 'image/png' }));
    for (const [key, value] of Object.entries(fields)) body.set(key, String(value));
    return postPhoto(
      new Request(`${ORIGIN}/api/resume/photo/web`, {
        method: 'POST',
        body,
        headers: { host: 'localhost:3100', origin },
      }),
    );
  };
  const onPage = () =>
    getPagePhoto(request('/r/asha-sample/photo'), {
      params: Promise.resolve({ address: 'asha-sample' }),
    });
  const WHOLE = { x: 0, y: 0, size: 1 };

  it('is its owner’s alone until it is published, and gone when they remove it', async () => {
    expect((await getPhoto()).status).toBe(404);
    expect((await post(WHOLE, 'https://elsewhere.example')).status).toBe(403);
    expect((await post({ x: 3, y: 0, size: 1 })).status).toBe(400);
    expect((await post(WHOLE)).status).toBe(204);
    expect((await getPhoto()).headers.get('content-type')).toBe('image/jpeg');
    signedIn = { id: ben, kind: 'candidate' };
    expect((await getPhoto()).status).toBe(404);
    signedIn = { id: world.asha, kind: 'candidate' };
    await saveResumeSettings(world.asha, {
      ...DEFAULT_SETTINGS,
      page: { ...DEFAULT_SETTINGS.page, photo: true },
    });
    expect((await onPage()).status).toBe(404);
    await publishWebPage(world.asha, {
      address: 'asha-sample',
      contact: NO_CONTACT,
      isUnreachable: true,
      isListed: false,
    });
    const seen = await onPage();
    expect(seen.status).toBe(200);
    expect(Object.fromEntries(seen.headers)).toMatchObject({
      'content-type': 'image/jpeg',
      'x-robots-tag': 'noindex, nofollow, noarchive',
    });
    const gone = new Request(`${ORIGIN}/api/resume/photo/web`, {
      method: 'DELETE',
      headers: { host: 'localhost:3100', origin: ORIGIN },
    });
    expect((await dropPhoto(gone)).status).toBe(204);
    expect((await onPage()).status).toBe(404);
  });
});

describe('the pictures in a story', () => {
  const post = async (origin = ORIGIN) => {
    const body = new FormData();
    const image = await sharp({
      create: { width: 900, height: 600, channels: 3, background: '#224466' },
    })
      .png()
      .toBuffer();
    body.set('picture', new File([new Uint8Array(image)], 'shop.png', { type: 'image/png' }));
    return postPicture(
      new Request(`${ORIGIN}/api/resume/pictures`, {
        method: 'POST',
        body,
        headers: { host: 'localhost:3100', origin },
      }),
    );
  };
  const mine = (picture: string) =>
    getPicture(request(`/api/resume/pictures/${picture}`), {
      params: Promise.resolve({ picture }),
    });
  const drop = (picture: string, origin = ORIGIN) =>
    dropPicture(
      new Request(`${ORIGIN}/api/resume/pictures/${picture}`, {
        method: 'DELETE',
        headers: { host: 'localhost:3100', origin },
      }),
      { params: Promise.resolve({ picture }) },
    );
  const onPage = (picture: string) =>
    getPagePicture(request(`/r/asha-sample/pictures/${picture}`), {
      params: Promise.resolve({ address: 'asha-sample', picture }),
    });

  it('are their owner’s alone until published, and gone when removed', async () => {
    expect((await post('https://elsewhere.example')).status).toBe(403);
    const saved = await post();
    expect(saved.status).toBe(201);
    const { id } = (await saved.json()) as { id: string };
    expect((await mine(id)).headers.get('content-type')).toBe('image/jpeg');
    signedIn = { id: ben, kind: 'candidate' };
    expect((await mine(id)).status).toBe(404);
    signedIn = { id: world.asha, kind: 'candidate' };
    await saveResumeSettings(world.asha, {
      ...DEFAULT_SETTINGS,
      showcase: {
        ...NO_SHOWCASE,
        stories: [
          {
            ...newStory('a1'),
            title: 'The slow desk',
            did: 'Moved it',
            pictures: [{ id, isTall: false, caption: '' }],
          },
        ],
      },
    });
    expect((await onPage(id)).status).toBe(404);
    await publishWebPage(world.asha, {
      address: 'asha-sample',
      contact: NO_CONTACT,
      isUnreachable: true,
      isListed: false,
    });
    const seen = await onPage(id);
    expect(seen.status).toBe(200);
    expect(seen.headers.get('content-type')).toBe('image/jpeg');
    for (const odd of ['../admin', 'x', '0'.repeat(32)]) {
      expect((await onPage(odd)).status).toBe(404);
      expect((await mine(odd)).status).toBe(404);
    }
    expect((await drop(id, 'https://elsewhere.example')).status).toBe(403);
    expect((await drop(id)).status).toBe(204);
    expect((await onPage(id)).status).toBe(404);
    expect((await mine(id)).status).toBe(404);
  });
});
