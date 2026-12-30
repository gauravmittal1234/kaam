import type { PageSessionRequest } from '../../page-contract';
import {
  canRecord,
  CannotStart,
  openMicrophone,
  shareCall,
  type StartProblem,
  type Streams,
} from '../../recording/engine';

/**
 * Everything the browser has to be asked for, in one go and straight from a click. The call
 * comes first: its window opens only while the click is fresh, the microphone's does not mind.
 */
export async function openStreams({
  mode,
  setting,
}: Pick<PageSessionRequest, 'mode' | 'setting'>): Promise<Streams> {
  if (!canRecord()) throw new CannotStart('unsupported');
  const call = setting === 'call' && mode === 'everyone' ? await shareCall() : null;
  try {
    const mic = await openMicrophone(setting === 'room');
    return { mic, tab: call?.stream ?? null, surface: call?.surface ?? null };
  } catch (error) {
    call?.stream.getTracks().forEach((track) => track.stop());
    throw error;
  }
}

export const problemOf = (error: unknown): StartProblem =>
  error instanceof CannotStart ? error.problem : 'unsupported';
