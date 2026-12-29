import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui';
import { ProposedTime } from './ProposedTime';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => undefined, push: () => undefined }),
}));

const line = (isKept: boolean) =>
  renderToStaticMarkup(
    <ToastProvider>
      <ProposedTime pitchId={7} facts={{ startsAt: '2027-01-05T11:00' }} isKept={isKept} />
    </ToastProvider>,
  );

it('offers to add the time, and leads to the application once it is kept', () => {
  expect(line(false)).toContain('Add Tue 5 Jan, 11:00 am');
  expect(line(false)).toContain('aria-haspopup="dialog"');
  expect(line(true)).toContain('Added: Tue 5 Jan, 11:00 am');
  expect(line(true)).toContain('href="/tracker/7"');
});
