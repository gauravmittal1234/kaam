import { notFound, redirect } from 'next/navigation';
import { getCurrentUser, homePathFor, setCameBy } from '@/lib/auth';
import { isPitchPage, settleCameBy } from '@/modules/growth';

export const dynamic = 'force-dynamic';

/**
 * The way in for the company, from the page of a pitch. The address of the page is kept in this
 * browser until they sign in, and never put in another address. Where they go is one of our own
 * paths, whatever the request says. An address with no page is not found, as the page itself is.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await isPitchPage(token))) notFound();
  const user = await getCurrentUser();
  if (user) {
    redirect((await settleCameBy(user, { pitch: token }, false)) ?? homePathFor(user.kind));
  }
  await setCameBy('pitch', token);
  redirect('/sign-in?as=hiring');
}
