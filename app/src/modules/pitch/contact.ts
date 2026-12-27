import { contactLineSchema, getPitchContact, type ContactItem } from '@/modules/resumes';
import type { PitchRow } from './queries';

/**
 * The contact line on the resume of a pitch. Until it is approved it follows the Resume page.
 * From the moment the email is with the mailbox it is the approved one, whatever has changed
 * since. An approval from before there was such a line covers a resume without one.
 */
export async function resumeContactOf(
  pitch: Pick<PitchRow, 'userId' | 'status' | 'approvedContact' | 'sentAt' | 'sendLockedAt'>,
): Promise<ContactItem[]> {
  const isBefore = pitch.status === 'approved' && pitch.approvedContact === null;
  if (pitch.sentAt || pitch.sendLockedAt || isBefore) {
    return contactLineSchema.safeParse(pitch.approvedContact).data ?? [];
  }
  return getPitchContact(pitch.userId);
}
