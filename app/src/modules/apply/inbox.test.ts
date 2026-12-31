import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMail } from '@/adapters/fakes/fake-mail';
import { resetConfig } from '@/lib/config';
import { closeDb, getPool } from '@/lib/db';
import { listPitches } from '@/modules/pitch';
import { overridePorts } from '@/ports/registry';
import { setUpPitchWorld } from '@/test/pitch';
import { getAlertMail, getReadyList, readDueInboxes, setAlertMail } from './index';
import { LINKEDIN_ALERT, NAUKRI_ALERT_HTML } from './mail/fixtures';
import { setMailOn } from './queries';

const NOW = new Date('2026-12-30T07:00:00Z');
const later = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);
let me: number;
let mail: FakeMail;

const switchOn = () => {
  vi.stubEnv('ALERT_MAIL_ENABLED', '1');
  resetConfig();
};
const put = (over: Partial<Parameters<FakeMail['putSiteMail']>[1]>, user = me) =>
  mail.putSiteMail(user, {
    messageId: 'm1',
    senderDomain: 'linkedin.com',
    receivedAt: NOW,
    bodyText: '',
    bodyHtml: '',
    ...over,
  });
const titles = async (site: string) =>
  (await getReadyList(me, { now: NOW })).rows
    .filter((row) => row.sites.includes(site))
    .map((row) => row.title);

beforeEach(async () => {
  me = (await setUpPitchWorld()).asha;
  mail = new FakeMail();
  overridePorts({ mail });
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetConfig();
});
afterAll(() => closeDb());

describe('job emails in Gmail', () => {
  it('is off unless it is switched on: nothing shows, nobody can allow it, nothing is read', async () => {
    await setMailOn(me, NOW);
    const read = vi.spyOn(mail, 'listSiteMail');
    expect(await getAlertMail(me)).toBeNull();
    await expect(setAlertMail(me, true)).rejects.toMatchObject({ code: 'not_found' });
    expect(await readDueInboxes({ now: NOW })).toBe(0);
    expect(read).not.toHaveBeenCalled();
  });

  it('reads nobody who did not allow it, and asks for a connected Gmail', async () => {
    switchOn();
    put({ bodyText: LINKEDIN_ALERT });
    await expect(setAlertMail(me, true)).rejects.toMatchObject({ code: 'conflict' });
    expect(await readDueInboxes({ now: NOW })).toBe(0);
    expect(await titles('linkedin')).toEqual([]);
  });

  it('keeps the jobs once, from the words or from the HTML, and nothing of the email', async () => {
    switchOn();
    await setMailOn(me, NOW);
    put({ bodyText: LINKEDIN_ALERT });
    put({ messageId: 'm2', senderDomain: 'mail.naukri.com', bodyHtml: NAUKRI_ALERT_HTML });
    expect(await readDueInboxes({ now: NOW })).toBe(1);
    expect((await titles('linkedin')).sort()).toEqual([
      'Product Manager, Payments',
      'Senior Product Manager',
    ]);
    expect(await titles('naukri')).toContain('Growth Manager');
    // Not before its turn, and then the same emails bring nothing new.
    expect(await readDueInboxes({ now: later(1) })).toBe(0);
    const count = async () =>
      (await getPool().query('SELECT count(*)::int AS n FROM job_finds')).rows[0]?.n;
    const before = await count();
    expect(await readDueInboxes({ now: later(7) })).toBe(1);
    expect(await count()).toBe(before);
    const { rows } = await getPool().query('SELECT mail_key FROM site_mail_seen');
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toContain('m1');
  });

  it('moves a job to Applied when the site says it has the application', async () => {
    switchOn();
    await setMailOn(me, NOW);
    put({
      senderDomain: 'naukri.com',
      bodyText: 'Your application for Growth Manager at Paperboat Example has been submitted.',
    });
    await readDueInboxes({ now: NOW });
    expect((await listPitches(me)).length).toBe(1);
    const row = (await getReadyList(me, { now: NOW })).rows.find((one) => one.isFromReceipt);
    expect(row).toMatchObject({ title: 'Growth Manager', state: 'applied' });
  });

  it('leaves a sender that is no job site alone', async () => {
    switchOn();
    await setMailOn(me, NOW);
    put({ senderDomain: 'notlinkedin.com', bodyText: LINKEDIN_ALERT });
    await readDueInboxes({ now: NOW });
    expect(await titles('linkedin')).toEqual([]);
  });

  it('stops when the person turns it off, which always works', async () => {
    switchOn();
    await setMailOn(me, NOW);
    await setAlertMail(me, false);
    put({ bodyText: LINKEDIN_ALERT });
    expect(await readDueInboxes({ now: NOW })).toBe(0);
  });
});
