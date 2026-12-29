import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { MailStatus } from '../types';
import { SendButton, type SendButtonProps } from './SendSheet';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined }) }));
// A closed dialog draws nothing: here it is always open, to read what it says.
vi.mock('@/components/ui', async (load) => ({
  ...(await load<Record<string, unknown>>()),
  Dialog: ({ title, children, actions }: Record<string, ReactNode>) => (
    <section>
      <h2>{title}</h2>
      {children}
      {actions}
    </section>
  ),
}));

const READY: MailStatus = { state: 'ready', address: 'asha@gmail.example' };
const priya = { name: 'Priya Example', email: 'priya@tidewater.example', isUnverified: true };
const sheet = (over: Partial<SendButtonProps> = {}) =>
  renderToStaticMarkup(
    <SendButton
      pitchId={12}
      to={priya}
      cc={null}
      mail={READY}
      isDevMailbox={false}
      fingerprint="as-shown"
      followUps="No follow-up is planned."
      unchecked={null}
      hasVoiceIntro={false}
      {...over}
    />,
  );

describe('the sheet that sends a pitch', () => {
  it('says who gets it, from which address, and what follows', () => {
    const out = sheet({ cc: { ...priya, name: 'Rhea Example', email: 'rhea@tidewater.example' } });
    for (const words of [
      'Send to Priya Example',
      'priya@tidewater.example',
      'Not verified',
      'rhea@tidewater.example',
      'asha@gmail.example',
      'No follow-up is planned.',
    ])
      expect(out).toContain(words);
  });

  it('keeps what goes with it folded, and the press off for its first moment', () => {
    const out = sheet();
    expect(out).toMatch(/<details[^>]*data-testid="sent-with"/);
    expect(out).not.toMatch(/<details[^>]*open/);
    expect(out).toMatch(/data-testid="send-pitch"[^>]*disabled/);
  });

  it('says what is not checked, and that the hiring team sees it too, before the press', () => {
    const out = sheet({ unchecked: '1 sentence not checked', rolishNotice: 'ALSO THERE' });
    expect(out.indexOf('1 sentence not checked')).toBeLessThan(out.indexOf('send-pitch'));
    expect(out).toContain('ALSO THERE');
  });

  it('is where Gmail is connected, with nothing to send with until it is', () => {
    for (const state of ['not_connected', 'needs_reconnect'] as const) {
      const out = sheet({ mail: { state, address: null } });
      expect(out).toContain('data-testid="connect-gmail"');
      expect(out).not.toContain('data-testid="send-pitch"');
    }
    const off = sheet({ mail: { state: 'off', address: null } });
    expect(off).toContain('switched off');
    expect(off).not.toContain('data-testid="send-pitch"');
  });
});
