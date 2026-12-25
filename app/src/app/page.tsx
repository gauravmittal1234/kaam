import { redirect } from 'next/navigation';
import { SIGN_IN_PATH, getCurrentUser, homePathFor } from '@/lib/auth';

/** The root address only routes: signed-in people go home, everyone else signs in. */
export default async function RootPage() {
  const user = await getCurrentUser();
  redirect(user ? homePathFor(user.kind) : SIGN_IN_PATH);
}
