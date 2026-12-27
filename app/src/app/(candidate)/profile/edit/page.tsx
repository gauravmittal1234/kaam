import { redirect } from 'next/navigation';

/** A profile is edited where it is read. Older links still lead there. */
export default function EditProfilePage() {
  redirect('/profile');
}
