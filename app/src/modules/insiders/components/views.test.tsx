import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NetworkTabs, NotOpenYet } from './Parts';

describe('booking is said not to be open', () => {
  it('with the stand-in payment service: not open, a test, and nobody is charged', () => {
    const html = renderToStaticMarkup(<NotOpenYet mode="stand_in" />);
    expect(html).toContain('data-testid="payments-not-live"');
    expect(html).toContain('Booking is not open yet');
    expect(html).toContain('This is a test.');
    expect(html).toContain('nobody is charged or paid');
  });

  it('with Razorpay’s test mode: which card to use. With real money: nothing', () => {
    expect(renderToStaticMarkup(<NotOpenYet mode="test" />)).toContain('use its test card');
    expect(renderToStaticMarkup(<NotOpenYet mode="live" />)).toBe('');
  });

  it('without a payment service: not open, and nothing about a test', () => {
    const html = renderToStaticMarkup(<NotOpenYet mode="off" />);
    expect(html).toContain('data-testid="booking-off"');
    expect(html).toContain('Booking is not open yet');
    expect(html).toContain('nobody can book a session');
    expect(html).not.toContain('test.');
  });

  it('shows the same three parts on every page, and marks Insiders while booking is off', () => {
    const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map(([, href]) => href);
    for (const current of ['/network', '/groups', '/insiders'] as const) {
      const off = renderToStaticMarkup(<NetworkTabs current={current} isBookingOn={false} />);
      expect(hrefs(off)).toEqual(['/network', '/groups', '/insiders']);
      expect(off).toContain('Not open yet');
      const on = renderToStaticMarkup(<NetworkTabs current={current} isBookingOn />);
      expect(hrefs(on)).toEqual(['/network', '/groups', '/insiders']);
      expect(on).not.toContain('Not open yet');
    }
  });
});
