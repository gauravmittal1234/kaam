'use server';

import { confirmEntry, leaveWaitlist } from '@/modules/waitlist';

/**
 * The buttons on the pages the emails open. The token is the permission: no session is read.
 * A token that is wrong, used up or expired gets one answer.
 */

export interface LinkState {
  result?: 'done' | 'dead';
}

const tokenIn = (formData: FormData): string => {
  const token = formData.get('token');
  return typeof token === 'string' ? token : '';
};

export async function confirmPlaceAction(
  _previous: LinkState,
  formData: FormData,
): Promise<LinkState> {
  return { result: (await confirmEntry(tokenIn(formData))) ? 'done' : 'dead' };
}

export async function leaveListAction(
  _previous: LinkState,
  formData: FormData,
): Promise<LinkState> {
  return { result: (await leaveWaitlist(tokenIn(formData))) ? 'done' : 'dead' };
}
