import { unstable_rethrow } from 'next/navigation';

/** Said when no answer came. The press may have arrived all the same, so it does not say it failed. */
export const NO_ANSWER =
  'We did not get an answer, so this may not have gone through. Check your connection and try again.';

export interface Unreached {
  ok: false;
  error: string;
  /** No answer came at all. Reading the screen again would fail too, and lose what was typed. */
  isUnreached: true;
}

/**
 * Ask the server for something, and come back with words when it cannot be reached. Left to
 * throw, a dropped connection puts "This screen did not load" in place of the whole screen,
 * and what was typed goes with it.
 */
export async function reach<T>(ask: () => Promise<T>): Promise<T | Unreached> {
  try {
    return await ask();
  } catch (error) {
    // Redirects and "not found" travel as errors, and belong to Next.
    unstable_rethrow(error);
    return { ok: false, error: NO_ANSWER, isUnreached: true };
  }
}

export const isUnreached = (result: object): result is Unreached => 'isUnreached' in result;
