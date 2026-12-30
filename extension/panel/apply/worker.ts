import { ROLISH_ORIGIN } from '../../src/config';
import { ACCOUNT_KEY, type Account } from '../state';
import { ApplyApi } from './api';
import type { Again, FromPage, FromPanel, Halt } from './messages';
import { Runner, type Browser, type Store } from './runner';
import { APPLY_SITES, isOnSite, placeOf, SITE_KEYS } from './sites';
import { KEYS, LIMITS, type Run, type SiteChoices } from './state';

const ALARM = 'apply';
/** Kept when the browser closes. The rest lives as long as the browser does. */
const KEPT: readonly string[] = [
  KEYS.pause,
  KEYS.sites,
  KEYS.gone,
  KEYS.proven,
  KEYS.sent,
  ACCOUNT_KEY,
];
const areaOf = (key: string) =>
  KEPT.includes(key) ? chrome.storage.local : chrome.storage.session;
const store: Store = {
  get: async <T>(key: string) => ((await areaOf(key).get(key))[key] as T | undefined) ?? null,
  set: async (key, value) => {
    if (value === null) await areaOf(key).remove(key);
    else await areaOf(key).set({ [key]: value });
  },
};

const browser: Browser = {
  async open(url) {
    try {
      const { id } = await chrome.tabs.create({ url, active: true });
      if (id !== undefined) return id;
    } catch {
      // No window is open. One is made for it.
    }
    const id = (await chrome.windows.create({ url }))?.tabs?.[0]?.id;
    if (id === undefined) throw new Error('Chrome opened no tab.');
    return id;
  },
  async front(tabId) {
    const { windowId } = (await chrome.tabs.update(tabId, { active: true })) ?? {};
    if (windowId !== undefined) await chrome.windows.update(windowId, { focused: true });
  },
  async enter(tabId) {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['apply-page.js'] });
      return 'in';
    } catch {
      // Chrome tells us the address only of a site that was allowed.
      const { url } = await chrome.tabs.get(tabId).catch(() => ({ url: undefined }));
      return SITE_KEYS.some((key) => url && isOnSite(key, url)) ? 'not_loaded' : 'away';
    }
  },
  async halt(tabId) {
    await chrome.tabs.sendMessage(tabId, { kind: 'apply:halt' } satisfies Halt);
  },
  async go(tabId, url) {
    if (new URL(url).protocol !== 'https:') throw new Error('Not a page to open.');
    await chrome.tabs.update(tabId, { url });
  },
  async siteAt(tabId) {
    // Chrome tells us the address only of a site that was allowed.
    const { url } = await chrome.tabs.get(tabId);
    return SITE_KEYS.find((key) => url && isOnSite(key, url)) ?? null;
  },
  async again(tabId) {
    try {
      const message: Again = { kind: 'apply:again' };
      return ((await chrome.tabs.sendMessage(tabId, message)) as unknown) === true;
    } catch {
      return false;
    }
  },
  isOpen: (tabId) =>
    chrome.tabs.get(tabId).then(
      () => true,
      () => false,
    ),
};

async function allowedSites() {
  const choices = (await store.get<SiteChoices>(KEYS.sites)) ?? {};
  const allowed = await Promise.all(
    SITE_KEYS.map(
      async (key) =>
        choices[placeOf(key).key] !== undefined &&
        (await chrome.permissions.contains({ origins: [APPLY_SITES[key].origin] })),
    ),
  );
  return SITE_KEYS.filter((_, index) => allowed[index]);
}

/**
 * The runner in Chrome. Every listener is set when the worker starts, so that Chrome can wake it
 * for them. With no site switched on, or after Stop, there is no alarm, and nothing here does anything.
 */
export function startApplying(): void {
  const api = new ApplyApi(
    ROLISH_ORIGIN,
    async () => (await store.get<Account>(ACCOUNT_KEY))?.token ?? null,
  );
  const runner = new Runner(api, browser, store, allowedSites);

  const setAlarm = async () => {
    const isNeeded =
      (await store.get<Run>(KEYS.run)) !== null ||
      ((await store.get(KEYS.pause)) === null && (await allowedSites()).length > 0);
    if (!isNeeded) await chrome.alarms.clear(ALARM);
    else if (!(await chrome.alarms.get(ALARM))) {
      await chrome.alarms.create(ALARM, { periodInMinutes: 1 });
    }
  };
  const settle = (work: Promise<unknown>) => void work.catch(() => undefined).then(setAlarm);

  chrome.alarms.onAlarm.addListener(({ name }) => {
    if (name === ALARM) settle(runner.wake());
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    const kept = area === 'local' ? changes[ACCOUNT_KEY] : undefined;
    const token = (it: unknown) => (it as Account | undefined)?.token;
    if (kept && token(kept.oldValue) && token(kept.oldValue) !== token(kept.newValue)) {
      settle(runner.forget());
    }
  });
  chrome.runtime.onStartup.addListener(() => settle(runner.wake()));
  chrome.tabs.onUpdated.addListener((tabId, { status }) => {
    if (status === 'complete') void runner.loaded(tabId).catch(() => undefined);
  });
  chrome.tabs.onCreated.addListener(({ id, openerTabId }) => {
    if (id !== undefined && openerTabId !== undefined) {
      void runner.opened(id, openerTabId).catch(() => undefined);
    }
  });
  chrome.tabs.onRemoved.addListener((tabId) => {
    void runner.closed(tabId).catch(() => undefined);
  });
  chrome.runtime.onMessage.addListener(
    (message: FromPage | FromPanel, sender, answer: (told: unknown) => void) => {
      if (sender.id !== chrome.runtime.id || !message?.kind?.startsWith('apply:')) return false;
      const isOurs = sender.url?.startsWith(chrome.runtime.getURL('')) ?? false;
      if (isOurs) {
        if (message.kind === 'apply:stop') settle(runner.stop());
        else if (message.kind === 'apply:go') settle(runner.go());
        else if (message.kind === 'apply:look') settle(runner.check());
        return false;
      }
      const tabId = sender.tab?.id;
      if (tabId === undefined || sender.frameId !== 0) return false;
      runner.hear(tabId, message as FromPage).then(answer, () => answer({ do: 'nothing' }));
      // The page that would show signs of life is left. The alarm comes too, if this is lost.
      if (message.kind === 'apply:away') {
        setTimeout(() => settle(runner.wake()), LIMITS.leaving + 1000);
      }
      return true;
    },
  );
  settle(Promise.resolve());
}
