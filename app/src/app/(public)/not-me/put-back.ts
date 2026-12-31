import { takeWayBack } from '@/lib/auth/way-back';
import { endAllConnections } from '@/modules/assistant';
import { endAllBrowsers } from '@/modules/notetaker';
import { endAllPanelBrowsers } from '@/modules/panel';

/** The account goes back to the address before, and nothing that was connected to it stays. */
export const putAccountBack = (token: string, at: { now?: Date } = {}): Promise<'done' | 'dead'> =>
  takeWayBack(
    token,
    async (tx, userId, now) => {
      await endAllConnections(tx, userId, now);
      await endAllPanelBrowsers(tx, userId, now);
      await endAllBrowsers(tx, userId, now);
    },
    at,
  );
