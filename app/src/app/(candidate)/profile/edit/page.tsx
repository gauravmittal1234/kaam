import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { getConfirmedProfile, profileToForm } from '@/modules/profile';
import { ProfileForm } from '@/modules/profile/components';

export const metadata: Metadata = { title: 'Edit profile' };
export const dynamic = 'force-dynamic';

export default async function EditProfilePage() {
  const user = await requirePageUser('candidate');
  const profile = await getConfirmedProfile(user.id);
  if (!profile) redirect('/onboarding');
  const { input, sources } = profileToForm(profile);
  return <ProfileForm mode="edit" initial={input} sources={sources} resumeFileId={null} />;
}
