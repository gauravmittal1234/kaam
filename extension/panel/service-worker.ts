import { startApplying } from './apply/worker';
import { readTab } from './visit';

/** The applications a person approved, on the sites they switched on. It has its own folder. */
startApplying();

/**
 * Reading a page: on a click on the icon, or its shortcut, open the
 * panel and read that one page once. It never happens by itself.
 */
chrome.action.onClicked.addListener((tab) => {
  // First, and not after an await: Chrome opens a panel only in direct answer to a click.
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => undefined);
  if (tab.id !== undefined) void readTab(tab.windowId, tab.id);
});
