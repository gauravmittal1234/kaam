import { visitKey, visitOf } from './visit';

/**
 * The whole of what happens without the panel: on a click, open it and note the address of
 * the page. Nothing here watches tabs or runs in a page, so moving to another profile tells
 * Rolish nothing until the next click.
 */
chrome.action.onClicked.addListener((tab) => {
  // First, and not after an await: Chrome opens a panel only in direct answer to a click.
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => undefined);
  void chrome.storage.session.set({ [visitKey(tab.windowId)]: visitOf(tab.url) });
});
