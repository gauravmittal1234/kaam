import { notFound, redirect } from 'next/navigation';
import { getCurrentUser, homePathFor, setCameBy } from '@/lib/auth';
import { readInvite } from '@/modules/growth';

export const dynamic = 'force-dynamic';

/** They pressed Join: the code waits in this browser until they sign in, and in no address. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!(await readInvite(code))) notFound();
  const user = await getCurrentUser();
  // An invite is for somebody new, so there is nothing to keep for a person who has an account.
  if (user) redirect(homePathFor(user.kind));
  await setCameBy('friend', code);
  redirect('/sign-in');
}
