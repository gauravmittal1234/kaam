import { getConfig } from '@/lib/config';
import { registeredHandlers, registerJobHandler } from '@/lib/jobs/worker';
import { getLogger } from '@/lib/logger';
import { HIRING_REPORT_JOB } from './index';
import { makeReport } from './report';
import { getSnapshot } from './snapshot';

/** Imported once by the worker, which books it on a timer. */
if (!registeredHandlers()[HIRING_REPORT_JOB]) {
  registerJobHandler(HIRING_REPORT_JOB, async () => {
    if (!getConfig().areJobPagesOn) return;
    const now = new Date();
    if (await makeReport(await getSnapshot(now), now))
      getLogger().info('job_pages.hiring_report_counted');
  });
}
