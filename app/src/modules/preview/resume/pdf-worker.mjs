import { parentPort, workerData } from 'node:worker_threads';
import { getDocument } from 'unpdf/pdfjs';

/**
 * Takes the words out of one PDF, in a thread of its own that `pdf.ts` can stop at any moment.
 * Plain JavaScript because Node starts it directly. It writes nothing, fetches nothing, runs no
 * script and draws no font or picture of the file, and it answers with rows of words or with
 * the name of a problem, never with an error that could quote the file.
 */

/** Words further apart than this many letter heights are in another column. */
const COLUMN_GAP = 2.5;

function rowsOf(items) {
  const rows = [];
  let row = null;
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    const [, , c, d, x, y] = item.transform;
    const height = Math.hypot(c, d) || item.height || 10;
    if (item.str.trim() === '') {
      if (row && item.str && Math.abs(row.y - y) < height / 2) row.hasSpace = true;
      continue;
    }
    const gap = row ? x - row.right : 0;
    const isSame =
      row &&
      Math.abs(row.y - y) < Math.min(row.height, height) / 2 &&
      gap > -height &&
      gap < height * COLUMN_GAP;
    if (isSame) {
      row.text += (row.hasSpace || gap > height * 0.15 ? ' ' : '') + item.str;
      row.right = Math.max(row.right, x + item.width);
      row.hasSpace = false;
    } else {
      row = { text: item.str, x, right: x + item.width, y, height, hasSpace: false };
      rows.push(row);
    }
  }
  return rows.map(({ text, x, right, y, height }) => ({ text, x, right, y, height }));
}

async function read({ bytes, maxPages, maxLetters }) {
  const task = getDocument({
    data: bytes,
    verbosity: 0,
    isEvalSupported: false,
    enableXfa: false,
    disableFontFace: true,
    useSystemFonts: false,
    useWorkerFetch: false,
    useWasm: false,
    disableAutoFetch: true,
    disableStream: true,
    maxImageSize: 0,
    stopAtErrors: false,
  });
  const file = await task.promise;
  if (file.numPages > maxPages) return { problem: 'too_long' };
  const pages = [];
  let letters = 0;
  for (let number = 1; number <= file.numPages; number += 1) {
    const page = await file.getPage(number);
    const { items } = await page.getTextContent();
    const rows = rowsOf(items);
    letters += rows.reduce((sum, row) => sum + row.text.length, 0);
    if (letters > maxLetters) return { problem: 'too_long' };
    pages.push(rows);
    page.cleanup();
  }
  return { pages };
}

read(workerData).then(
  (answer) => parentPort.postMessage(answer),
  (error) =>
    parentPort.postMessage({
      problem: error?.name === 'PasswordException' ? 'locked' : 'damaged',
    }),
);
