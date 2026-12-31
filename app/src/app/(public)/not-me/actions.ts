'use server';

import type { LinkState } from '../waitlist/actions';
import { putAccountBack } from './put-back';

/** The button on the page the email opens. The token is the permission: no session is read. */
export async function notMeAction(_previous: LinkState, formData: FormData): Promise<LinkState> {
  const token = formData.get('token');
  return { result: await putAccountBack(typeof token === 'string' ? token : '') };
}
