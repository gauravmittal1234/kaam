import { afterEach, describe, expect, it } from 'vitest';
import { DevMailboxNotify } from '@/adapters/notify/dev-mailbox';
import { LocalStorage } from '@/adapters/storage/local-storage';
import { loadConfig } from '@/lib/config';
import { buildPorts, getPorts, overridePorts, resetPorts } from './registry';

afterEach(() => resetPorts());

describe('ports registry', () => {
  it('builds the default adapters from configuration', () => {
    const ports = buildPorts(loadConfig({ env: { NODE_ENV: 'test' }, envFiles: [] }));
    expect(ports.notify).toBeInstanceOf(DevMailboxNotify);
    expect(ports.storage).toBeInstanceOf(LocalStorage);
    expect(Object.keys(ports).sort()).toEqual(
      ['emailFinder', 'jobFeed', 'llm', 'mail', 'notify', 'payments', 'storage'].sort(),
    );
  });

  it('returns the same set on every call', () => {
    expect(getPorts()).toBe(getPorts());
  });

  it('lets a test swap one port and puts it back on reset', async () => {
    const sent: string[] = [];
    overridePorts({ notify: { send: async (notice) => void sent.push(notice.subject) } });
    await getPorts().notify.send({
      channel: 'email',
      to: 'a@example.test',
      subject: 'hi',
      body: '-',
    });
    expect(sent).toEqual(['hi']);
    resetPorts();
    expect(getPorts().notify).toBeInstanceOf(DevMailboxNotify);
  });
});
