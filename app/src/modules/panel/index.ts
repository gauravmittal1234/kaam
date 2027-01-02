/**
 * The side panel beside LinkedIn: the candidate's own browser, connected by the candidate.
 * It gets the address of a profile when they click, and what they type. It reads no page.
 */
export { PANEL_UPKEEP_EVERY_MS, PANEL_UPKEEP_JOB } from './job-kinds';
export { setApplied } from './job';
export { getAnswers } from './answers';
export { createPanelCode, listPanelBrowsers, removePanelBrowser } from './pairing';
export { PANEL_STORE_URL } from './store';
export { endAllTokens as endAllPanelBrowsers, type PanelBrowser } from './queries';
