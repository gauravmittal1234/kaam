import type { Platform } from './contract';
import type { SessionState } from './messages';

/** Works out which call site a tab is on from its address. The address itself goes nowhere. */
export function platformOf(url: string | undefined): Platform {
  let host: string;
  try {
    host = new URL(url ?? '').hostname;
  } catch {
    return 'other';
  }
  if (host === 'meet.google.com') return 'meet';
  if (host === 'zoom.us' || host.endsWith('.zoom.us')) return 'zoom';
  if (
    host === 'teams.microsoft.com' ||
    host === 'teams.live.com' ||
    host === 'teams.cloud.microsoft'
  )
    return 'teams';
  return 'other';
}

/** Time actually recorded: pauses are left out. */
export function elapsedMs(
  s: Pick<SessionState, 'startedAtMs' | 'pausedAtMs' | 'pausedTotalMs' | 'endedAtMs'>,
  now: number,
): number {
  if (s.startedAtMs === null) return 0;
  const until = s.pausedAtMs ?? s.endedAtMs ?? now;
  return Math.max(0, until - s.startedAtMs - s.pausedTotalMs);
}

export function formatClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
