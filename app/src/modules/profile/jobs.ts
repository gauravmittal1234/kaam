import { z } from 'zod';
import { registerJobHandler, registeredHandlers } from '@/lib/jobs/worker';
import { PARSE_RESUME_JOB, parseResumeFile } from './resume';

/** Background work for the profile module. Imported once by the worker. */

const payloadSchema = z.object({ resumeFileId: z.number().int().positive() });

if (!registeredHandlers()[PARSE_RESUME_JOB]) {
  registerJobHandler(PARSE_RESUME_JOB, async (payload) => {
    await parseResumeFile(payloadSchema.parse(payload).resumeFileId);
  });
}
