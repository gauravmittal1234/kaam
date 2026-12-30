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

/** The job sites that the panel may ask for, once. Nothing is allowed when it is installed. */
const jobSites = () => ({ origins: chrome.runtime.getManifest().optional_host_permissions ?? [] });
export const hasSites = (): Promise<boolean> =>
  chrome.permissions.contains(jobSites()).catch(() => false);
/** Chrome shows its own question. Only in direct answer to a press: nothing is awaited before. */
export const askForSites = (): Promise<boolean> =>
  chrome.permissions.request(jobSites()).catch(() => false);

/** Kept in Chrome's session storage: in memory, for this browser session, per window. */
export const visitKey = (windowId: number): string => `visit:${windowId}`;

/**
 * Read one tab, once. Chrome allows it after the person pressed the Rolish icon (or its shortcut)
 * on that tab, and until they leave for another site. From then on "Read this one" in the panel
 * works only on the job sites they allowed (`askForSites`). It is always a press that starts it.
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
