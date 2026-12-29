import { notFound } from 'next/navigation';
import { sharedJobId } from '@/lib/auth';
import { getSharedRole } from '@/modules/hiring';
import { drawRolePicture } from '@/modules/growth/picture';

export const dynamic = 'force-dynamic';

/** The picture LinkedIn and WhatsApp show with the link of a job: only what its page says. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = sharedJobId((await params).id);
  const role = id === null ? null : await getSharedRole(id);
  if (!role) notFound();
  return new Response(new Uint8Array(await drawRolePicture(role)), {
    headers: {
      'Content-Type': 'image/png',
      // Short: a role that is closed or changed must not live on in a picture.
      'Cache-Control': 'public, max-age=300',
      'X-Robots-Tag': 'noindex',
    },
  });
}
