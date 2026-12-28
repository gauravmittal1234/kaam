import path from 'node:path';
import { Worker } from 'node:worker_threads';

/**
 * The words of a PDF from a stranger, as rows with their places on the page. The file is opened
 * in a thread of its own with no settings or secrets in its environment. It is stopped when it
 * takes too long or too much memory: a small file can be made to unpack without end.
 */

export interface PdfRow {
  text: string;
  x: number;
  right: number;
  /** Counted from the foot of the page. */
  y: number;
  height: number;
}

export type PdfProblem = 'locked' | 'damaged' | 'too_long' | 'too_slow';
export type PdfReading = { pages: PdfRow[][] } | { problem: PdfProblem };

export const MAX_PAGES = 15;
const MAX_LETTERS = 60_000;
const MAX_MS = 10_000;
const LOOK_EVERY_MS = 50;
/** The whole process may grow by this much while one file is open. */
const MAX_GROWTH = 300 * 1024 * 1024;

const SCRIPT = () =>
  path.join(process.cwd(), 'src', 'modules', 'preview', 'resume', 'pdf-worker.mjs');

/** Takes over `bytes`: they are handed to the thread, not copied, and are gone when it ends. */
export function readPdfRows(bytes: Uint8Array, maxMs = MAX_MS): Promise<PdfReading> {
  // A copy of its own, so that a view on a shared buffer never hands over its neighbours.
  const own = new Uint8Array(bytes);
  return new Promise((resolve) => {
    const worker = new Worker(/* turbopackIgnore: true */ SCRIPT(), {
      workerData: { bytes: own, maxPages: MAX_PAGES, maxLetters: MAX_LETTERS },
      transferList: [own.buffer],
      env: {},
      execArgv: [],
      // What the library prints is not passed on: it could quote the file.
      stdout: true,
      stderr: true,
      resourceLimits: { maxOldGenerationSizeMb: 192, maxYoungGenerationSizeMb: 32 },
    });
    const from = process.memoryUsage.rss();
    let isDone = false;
    const finish = (answer: PdfReading) => {
      if (isDone) return;
      isDone = true;
      clearTimeout(late);
      clearInterval(watch);
      void worker.terminate().then(() => resolve(answer));
    };
    const late = setTimeout(() => finish({ problem: 'too_slow' }), maxMs);
    const watch = setInterval(() => {
      if (process.memoryUsage.rss() - from > MAX_GROWTH) finish({ problem: 'too_slow' });
    }, LOOK_EVERY_MS);
    worker.once('message', (answer: PdfReading) => finish(answer));
    worker.once('error', () => finish({ problem: 'damaged' }));
    worker.once('exit', () => finish({ problem: 'damaged' }));
  });
}
