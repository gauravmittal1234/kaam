import { drawInvitePicture } from '@/modules/growth/picture';

export const dynamic = 'force-dynamic';

/** The picture that goes with a friend's invite. The same for everybody: it names nobody. */
export async function GET() {
  return new Response(new Uint8Array(await drawInvitePicture()), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
      'X-Robots-Tag': 'noindex',
    },
  });
}
