/** Limits for the notetaker, per candidate. Plain values: safe to import from client components. */

const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

export const SESSIONS_PER_DAY = 20;
export const PAIRING_CODES_PER_DAY = 30;
/** Audio one candidate may have waiting on Rolish at once: about three four-hour recordings. */
export const STORED_BYTES_LIMIT = 400 * 1024 * 1024;

/** The cost guard. Audio sent to the AI in 30 days; an hour with both sides counts as two. */
export const AUDIO_HOURS_PER_PERIOD = 40;
export const AUDIO_SECONDS_LIMIT = AUDIO_HOURS_PER_PERIOD * 3600;
export const AUDIO_PERIOD_MS = 30 * DAY_MS;
export const SUMMARIES_PER_DAY = 10;

/** A recording with no "finish" is closed after this long without a new piece. */
export const IDLE_CLOSE_MS = 24 * HOUR_MS;
/** Audio is gone this long after "finish", written up or not. */
export const PROCESSING_LIMIT_MS = 24 * HOUR_MS;
/** Whatever else happened, no piece of audio is older than this. */
export const AUDIO_HARD_LIMIT_MS = 72 * HOUR_MS;

/** Upkeep gets this long after a limit, and a file this long to be written, before either counts. */
export const GRACE_MS = HOUR_MS;

/** Tries at one piece before it becomes a gap. */
export const CHUNK_ATTEMPTS = 3;
/** Tries at the notes of one recording, over all runs. "Try again" starts a new count. */
export const SUMMARY_ATTEMPTS = 2;
/** A four-hour transcript takes the stronger model longer than the usual minute. */
export const NOTES_TIMEOUT_MS = 3 * 60 * 1000;
/** Pieces sent to the AI at the same time. */
export const TRANSCRIBE_AT_ONCE = 4;
/** The longest transcript given to the AI for notes. About four hours of talk. */
export const SUMMARY_INPUT_CHARS = 240_000;
