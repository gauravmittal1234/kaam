'use server';

import { stopByLink } from '@/modules/job-search';
import type { LinkState } from '../waitlist/actions';

/** The button on the page the email opens. The token is the permission: no session is read. */
export async function stopJobEmailsAction(
  _previous: LinkState,
  formData: FormData,
): Promise<LinkState> {
  const token = formData.get('token');
  return { result: (await stopByLink(typeof token === 'string' ? token : '')) ? 'done' : 'dead' };
}
