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

  it('Connections offers only the way to Insiders while booking is off, and marks it', () => {
    const off = renderToStaticMarkup(<NetworkTabs current="/network" isBookingOn={false} />);
    expect(off).toContain('Not open yet');
    expect(off).not.toContain('Be an insider');
    expect(off).not.toContain('My sessions');
    const on = renderToStaticMarkup(<NetworkTabs current="/network" isBookingOn />);
    expect(on).toContain('Be an insider');
    expect(on).not.toContain('Not open yet');
  });
});
