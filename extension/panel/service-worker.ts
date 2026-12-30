import { readTab } from './visit';

/**
 * The whole of what happens without the panel: on a click on the icon, or its shortcut, open the
 * panel and read that one page once. Nothing here watches tabs or runs by itself.
 */
chrome.action.onClicked.addListener((tab) => {
  // First, and not after an await: Chrome opens a panel only in direct answer to a click.
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => undefined);
  if (tab.id !== undefined) void readTab(tab.windowId, tab.id);
});
