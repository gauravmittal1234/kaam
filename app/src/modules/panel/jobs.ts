import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { PANEL_UPKEEP_JOB } from './job-kinds';
import { runPanelUpkeep } from './pairing';

/** Background work for the side panel. Imported once by the worker. */
if (!registeredHandlers()[PANEL_UPKEEP_JOB]) {
  registerJobHandler(PANEL_UPKEEP_JOB, () => runPanelUpkeep(), { timeoutMs: 60_000 });
}
