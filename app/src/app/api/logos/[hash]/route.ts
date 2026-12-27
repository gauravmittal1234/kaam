import { errors } from '@/lib/errors';
import { errorResponse } from '@/lib/http/api';
import { loadLogoImage } from '@/modules/companies';

/**
 * A company's logo, by the hash of its bytes: a new logo has a new address, so this one can be
 * kept for a year. A company's public mark, so no session is asked for. An unknown hash, and
 * one of a company that may not show a logo, answer 404.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ hash: string }> },
): Promise<Response> {
  try {
    const image = await loadLogoImage((await params).hash);
    if (!image) throw errors.notFound();
    return new Response(new Uint8Array(image), {
      headers: {
        'Content-Type': 'image/webp',
        'Content-Length': String(image.byteLength),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return errorResponse(error, 'companies.logo_not_served');
  }
}
