import type { PageReading } from './read/rules';

/** What the last click on the Rolish icon found, for the panel of the same window. */
export interface Visit {
  tabId: number;
  /** Tells two clicks on the same page apart. */
  at: number;
  /** 'blocked': Chrome lets no extension read this page, or the click has worn off. */
  status: 'reading' | 'done' | 'blocked';
  reading: PageReading | null;
}

/** Kept in Chrome's session storage: in memory, for this browser session, per window. */
export const visitKey = (windowId: number): string => `visit:${windowId}`;

/**
 * Read one tab, once. Chrome allows it only after the person pressed the Rolish icon (or its
 * shortcut) on that tab, and until they leave the site: there is no permission to do it alone.
 */
export async function readTab(windowId: number, tabId: number): Promise<Visit> {
  const at = Date.now();
  const keep = async (visit: Visit) => {
    await chrome.storage.session.set({ [visitKey(windowId)]: visit });
    return visit;
  };
  await keep({ tabId, at, status: 'reading', reading: null });
  try {
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId },
      files: ['page.js'],
    });
    const reading = (frame?.result ?? null) as PageReading | null;
    return await keep({ tabId, at, status: 'done', reading });
  } catch {
    return keep({ tabId, at, status: 'blocked', reading: null });
  }
}
