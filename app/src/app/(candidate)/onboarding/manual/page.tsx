import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { getConfirmedProfile, getPreferences } from '@/modules/profile';
import { ProfileForm } from '@/modules/profile/components';

export const metadata: Metadata = { title: 'Fill in your profile' };
export const dynamic = 'force-dynamic';

/** Type a profile in without a resume. Someone who already has one edits it instead. */
export default async function ManualProfilePage() {
  const user = await requirePageUser('candidate');
  if (await getConfirmedProfile(user.id)) redirect('/profile/edit');
  return (
    <ProfileForm
      mode="manual"
      initial={{ fullName: user.displayName ?? '', experience: [], education: [], skills: [] }}
      sources={{}}
      resumeFileId={null}
      isSetup={!(await getPreferences(user.id)).isSaved}
    />
  );
}
