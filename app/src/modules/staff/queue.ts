/** A time limit on one item. `name` is stored with the alert, so it does not change. */
export interface StaffClock {
  name: 'acknowledge' | 'decision';
  startedAt: Date;
  dueAt: Date;
}

export interface StaffQueueItem {
  id: number;
  /** When it came in, where its module says so. */
  since?: Date;
  /** Only the clocks still running for this item. */
  clocks: StaffClock[];
}

export interface StaffQueue {
  /** Stored with each alert, so it does not change. */
  key: string;
  label: string;
  /** New items wait until this long after the last email, so that they arrive together. */
  quietMinutes: number;
  load(now: Date): Promise<StaffQueueItem[]>;
}

const registered = new Map<string, StaffQueue>();

/** Call from a module's `jobs.ts`. Registering the same queue again changes nothing. */
export function registerStaffQueue(queue: StaffQueue): void {
  registered.set(queue.key, queue);
}

export const registeredStaffQueues = (): StaffQueue[] => [...registered.values()];
