import { ApiError } from './api';
import { chunkKey, type ChunkStore, type LocalChunk } from './chunk-store';
import type { ChunkResponse, Track } from './contract';

export type UploaderEvent =
  | { type: 'confirmed'; track: Track; seq: number }
  | { type: 'lost'; track: Track; seq: number }
  | { type: 'retrying'; attempt: number; delayMs: number }
  | { type: 'blocked'; reason: 'unauthorised' }
  | { type: 'drained' };

export interface UploaderStats {
  pending: number;
  confirmed: number;
  lost: { track: Track; seq: number }[];
  blocked: 'unauthorised' | null;
}

export interface UploaderOptions {
  store: ChunkStore;
  api: { uploadChunk(chunk: LocalChunk): Promise<ChunkResponse> };
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  onEvent?: (event: UploaderEvent) => void;
}

const BASE_DELAY_MS = 1000;
const MAX_DELAY_MS = 60_000;

/** 1 s, 2 s, 4 s ... capped at a minute, moved up or down by as much as a quarter. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.min(attempt - 1, 20));
  return Math.min(MAX_DELAY_MS, Math.round(base * (0.75 + random() * 0.5)));
}

/**
 * Sends waiting chunks to Rolish one at a time, oldest first.
 *
 * A chunk is written to the store before anything else and removed only when the server has
 * confirmed it (or has said it will never accept it). Uploads are safe to repeat: the server
 * recognises the idempotency key.
 */
export class ChunkUploader {
  private readonly store: ChunkStore;
  private readonly api: UploaderOptions['api'];
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;
  private readonly onEvent: (event: UploaderEvent) => void;
  private running: Promise<void> | null = null;
  private halted = false;
  /** Asked to send while a run was already ending. */
  private again = false;
  /** Ends the wait before the next try. */
  private wake: () => void = () => undefined;
  private pending = 0;
  private confirmed = 0;
  private lost: { track: Track; seq: number }[] = [];
  private blocked: 'unauthorised' | null = null;

  constructor(options: UploaderOptions) {
    this.store = options.store;
    this.api = options.api;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.random = options.random ?? Math.random;
    this.onEvent = options.onEvent ?? (() => undefined);
  }

  /** Save a new chunk to disk, then start sending if not already doing so. */
  async enqueue(chunk: LocalChunk): Promise<void> {
    await this.store.put(chunk);
    this.pending += 1;
    this.resume();
  }

  /** Start (or restart) sending whatever is in the store. Safe to call at any time. */
  resume(): void {
    if (this.halted) return;
    if (this.running) {
      this.again = true;
      return;
    }
    this.blocked = null;
    this.running = this.pump().finally(() => {
      this.running = null;
      if (this.again) this.resume();
    });
  }

  /** Stop after the request in flight, without waiting for the next try. Chunks stay stored. */
  halt(): void {
    this.halted = true;
    this.wake();
  }

  async whenIdle(): Promise<void> {
    while (this.running) await this.running;
  }

  stats(): UploaderStats {
    return {
      pending: this.pending,
      confirmed: this.confirmed,
      lost: [...this.lost],
      blocked: this.blocked,
    };
  }

  private async pump(): Promise<void> {
    let attempt = 0;
    while (!this.halted) {
      this.again = false;
      const waiting = await this.store.list();
      this.pending = waiting.length;
      const next = waiting[0];
      if (!next) {
        this.onEvent({ type: 'drained' });
        return;
      }
      const where = { track: next.track, seq: next.seq };
      try {
        await this.api.uploadChunk(next);
        await this.store.delete(chunkKey(next));
        this.pending -= 1;
        this.confirmed += 1;
        attempt = 0;
        this.onEvent({ type: 'confirmed', ...where });
      } catch (error) {
        const api = error instanceof ApiError ? error : new ApiError('network', 0);
        if (api.code === 'unauthorised') {
          this.blocked = 'unauthorised';
          this.onEvent({ type: 'blocked', reason: 'unauthorised' });
          return;
        }
        if (api.retryable) {
          attempt += 1;
          const delayMs = backoffDelay(attempt, this.random);
          this.onEvent({ type: 'retrying', attempt, delayMs });
          await Promise.race([
            this.sleep(delayMs),
            new Promise<void>((resolve) => (this.wake = resolve)),
          ]);
          continue;
        }
        // The server will never take this chunk (too large, invalid, session closed or deleted).
        await this.store.delete(chunkKey(next));
        this.pending -= 1;
        this.lost.push(where);
        attempt = 0;
        this.onEvent({ type: 'lost', ...where });
      }
    }
  }
}
