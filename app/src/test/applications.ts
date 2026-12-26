import { getPool } from '@/lib/db';
import type { Notice } from '@/ports/notify';
import { overridePorts } from '@/ports/registry';
import { createApplicationForSentPitch, markCompanyReviewed } from '@/modules/hiring';
import { addVerifiedHiringUser, type VerifiedHiring } from './hiring';
import { sendPitch, setUpOutreachWorld, type OutreachWorld } from './outreach';

/** When the pitch in the application world was sent: Saturday 26 December 2026, 11:30 am in India. */
export const APPLIED = new Date('2026-12-26T06:00:00Z');
const EARLIER = new Date('2026-12-26T05:00:00Z');

export interface ApplicationWorld extends OutreachWorld {
  /** Verified at Tidewater Pay, the company the candidate pitched. */
  priya: VerifiedHiring;
  ravi: VerifiedHiring;
  /** Verified at another company, which Rolish has reviewed as well. */
  zed: VerifiedHiring;
  /** Asha's sent pitch, as Tidewater's hiring team has it on Rolish. */
  applicationId: number;
}

export async function setUpApplicationWorld(): Promise<ApplicationWorld> {
  const world = await setUpOutreachWorld();
  const priya = await addVerifiedHiringUser('priya.h', 'priya.hiring@tidewater.example', {
    fullName: 'Priya Example',
    now: EARLIER,
  });
  const ravi = await addVerifiedHiringUser('ravi.h', 'ravi.hiring@tidewater.example', {
    fullName: 'Ravi Example',
    now: EARLIER,
  });
  const zed = await addVerifiedHiringUser('zed.h', 'zed@harbourline.example', {
    companyName: 'Harbourline (fictional)',
    now: EARLIER,
  });
  await markCompanyReviewed(zed.companyId, true);
  await sendPitch(world, APPLIED);
  const applicationId = await createApplicationForSentPitch(world.asha, world.pitchId, {
    now: APPLIED,
  });
  if (!applicationId) throw new Error('No application was created.');
  const notices: Notice[] = [];
  overridePorts({ notify: { send: async (notice) => void notices.push(notice) } });
  return { ...world, notices, priya, ravi, zed, applicationId };
}

/** Rolish takes back its review of the company, as when staff find a problem with it. */
export async function withdrawReview(company: VerifiedHiring): Promise<void> {
  await getPool().query('UPDATE companies SET created_by_user_id = $2 WHERE id = $1', [
    company.companyId,
    company.user.id,
  ]);
  await markCompanyReviewed(company.companyId, false);
}
