import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Thread, type ThreadEvent } from './parts';

const day = (date: number) => new Date(Date.UTC(2026, 11, date, 10));
const message = (id: number, date: number) => ({
  id,
  side: 'hiring' as const,
  body: `Message ${id}`,
  senderName: 'Priya Example',
  sentAt: day(date),
  isUnread: false,
});
const events: ThreadEvent[] = [
  { id: 'e1', text: 'It arrived.', at: day(1) },
  {
    id: 'e2',
    text: 'It moved to the offer stage.',
    at: day(20),
    open: { href: '/tracker/7', label: 'See it', icon: 'star' },
  },
];
const render = (props: { hasOlder?: boolean; isOlder?: boolean }) =>
  renderToStaticMarkup(
    <Thread
      messages={[message(1, 5), message(2, 10)]}
      events={events}
      mine="candidate"
      path="/messages/hiring/1"
      hasOlder={false}
      isOlder={false}
      {...props}
    />,
  );

describe('what happened, between the messages', () => {
  it('stands where it happened', () => {
    const words = render({}).replace(/<[^>]+>/g, ' ');
    const order = ['It arrived.', 'Message 1', 'Message 2', 'It moved to the offer stage.'];
    expect(order.map((text) => words.indexOf(text))).toEqual(
      order.map((text) => words.indexOf(text)).toSorted((a, b) => a - b),
    );
    expect(render({})).toContain('href="/tracker/7"');
  });

  it('leaves out what came before a list that is cut, and all of it among older messages', () => {
    expect(render({ hasOlder: true })).not.toContain('It arrived.');
    expect(render({ hasOlder: true })).toContain('It moved to the offer stage.');
    expect(render({ isOlder: true })).not.toContain('thread-event');
  });
});
