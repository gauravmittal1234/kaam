/**
 * Background service worker. Chrome shuts it down whenever it is idle, so it keeps nothing in
 * memory: every event builds on what the Controller reads from storage.
 */
import { RolishApi } from './api';
import { IdbChunkStore } from './chunk-store';
import { ROLISH_ORIGIN } from './config';
import { Controller, type ChromeLike } from './controller';
import {
  startInputSchema,
  type BannerAction,
  type OffscreenEvent,
  type PopupMessage,
} from './messages';

const controller = new Controller({
  chrome: chrome as unknown as ChromeLike,
  origin: ROLISH_ORIGIN,
  createApi: (getToken) => new RolishApi({ origin: ROLISH_ORIGIN, getToken }),
  now: () => Date.now(),
  uuid: () => crypto.randomUUID(),
  clearChunks: () => new IdbChunkStore().clear(),
});

// Runs on every wake. It never starts a capture; it only tidies up after one that was cut short.
void controller.recover();
chrome.runtime.onStartup.addListener(() => void controller.recover());

const OWN_PAGE = `chrome-extension://${chrome.runtime.id}/`;
const BANNER_ACTIONS: readonly string[] = ['pause', 'resume', 'stop'] satisfies BannerAction[];
const OFFSCREEN_EVENTS: readonly string[] = ['recorded', 'progress', 'drained', 'ended'];

async function handlePopup(message: PopupMessage): Promise<unknown> {
  switch (message.type) {
    case 'popup/open':
      await controller.opened(typeof message.tabId === 'number' ? message.tabId : null);
      return controller.view();
    case 'popup/view':
      return controller.view();
    case 'popup/pair':
      return controller.pair(String(message.code));
    case 'popup/disconnect':
      return controller.disconnect();
    case 'popup/openConsent':
      return controller.openConsent(Number(message.tabId));
    case 'popup/cancelConsent':
      return controller.cancelConsent();
    case 'popup/interviews': {
      const interviews = await controller.listInterviews();
      return interviews ? { ok: true, interviews } : { ok: false };
    }
    case 'popup/employerCheck':
      return controller.employerCheck(String(message.interviewId));
    case 'popup/start': {
      const input = startInputSchema.safeParse(message.input);
      if (!input.success)
        return {
          ok: false,
          view: await controller.view(),
          error: { code: 'not_allowed', message: 'That cannot be done right now.' },
        };
      return controller.start(input.data);
    }
    case 'popup/pause':
      return controller.pause();
    case 'popup/resume':
      return controller.resume();
    case 'popup/stop':
      return controller.stop();
    case 'popup/abort':
      return controller.abort();
    case 'popup/forgetDeletes':
      return controller.forgetDeletes();
    case 'popup/reset':
      return controller.reset();
    default:
      return undefined;
  }
}

chrome.runtime.onMessage.addListener(
  (message: { type?: unknown; target?: unknown }, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || typeof message?.type !== 'string') return false;
    if (message.target === 'offscreen' || message.type === 'state/changed') return false;
    const type = message.type;
    const fromOwnPage = (sender.url ?? '').startsWith(OWN_PAGE);

    if (type === 'banner/action') {
      // Comes from the banner on the call tab. Only the three known actions, only from that tab.
      const action = (message as { action?: unknown }).action;
      if (typeof action === 'string' && BANNER_ACTIONS.includes(action)) {
        void controller.onBannerMessage(sender.tab?.id, action as BannerAction);
      }
      return false;
    }
    if (!fromOwnPage) return false;

    if (OFFSCREEN_EVENTS.includes(type)) {
      void controller.onOffscreenEvent(message as OffscreenEvent);
      return false;
    }
    if (type.startsWith('popup/')) {
      handlePopup(message as PopupMessage).then(sendResponse, () => sendResponse(undefined));
      return true; // the answer comes later
    }
    return false;
  },
);

chrome.tabs.onRemoved.addListener((tabId) => void controller.onTabRemoved(tabId));
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === 'complete') void controller.onTabUpdated(tabId);
});
