import { webFont } from '@/modules/resumes/web-resume/fonts';

/** One font file of a web resume's design. The name changes with the file, so it is kept long. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ file: string }> },
): Promise<Response> {
  const bytes = webFont((await context.params).file);
  if (!bytes) return new Response('Not found', { status: 404 });
  return new Response(bytes, {
    headers: {
      'Content-Type': 'font/woff2',
      'Content-Length': String(bytes.length),
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
