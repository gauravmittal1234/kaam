'use server';

import { stopByLink } from '@/modules/picks';
import type { LinkState } from '../waitlist/actions';

/** The button on the page the email opens. The token is the permission: no session is read. */
export async function stopPicksAction(
  _previous: LinkState,
  formData: FormData,
): Promise<LinkState> {
  const token = formData.get('token');
  return { result: (await stopByLink(typeof token === 'string' ? token : '')) ? 'done' : 'dead' };
}
