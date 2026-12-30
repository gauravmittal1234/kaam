/**
 * Runs inside the page, once, in direct answer to a click on the Rolish icon. Its last value is
 * handed to the extension by Chrome. It leaves nothing behind on the page.
 */
import { readPage, type PageReading } from './read/read';

export const read = (): PageReading | null => {
  try {
    return readPage();
  } catch {
    return null;
  }
};
