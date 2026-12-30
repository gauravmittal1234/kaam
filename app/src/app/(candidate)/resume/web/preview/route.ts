import { requireRole } from '@/lib/auth';
import { errors } from '@/lib/errors';
import { errorResponse } from '@/lib/http/api';
import { getResumeSettings, getResumeSource, getWebArt, NO_CONTACT } from '@/modules/resumes';
import { publicDocument } from '@/modules/resumes/public-copy';
import { previewResumeHtml } from '@/modules/resumes/public-html';
import { lookFromAccent, lookOf } from '@/modules/resumes/web-resume/designs';

/**
 * The caller's own page as it would be, on a whole screen, before anything is public. The address
 * names the design and which contact lines are ticked, never what is in them.
 */
export async function GET(request: Request): Promise<Response> {
  try {
    const user = await requireRole('candidate');
    const source = await getResumeSource(user.id);
    if (!source) throw errors.notFound('Add your resume first.');
    const settings = await getResumeSettings(user.id);
    const asked = new URL(request.url).searchParams;
    const shown = new Set((asked.get('show') ?? '').split('.'));
    const contact = {
      ...NO_CONTACT,
      email: shown.has('email'),
      phone: shown.has('phone'),
      city: shown.has('city'),
      links: shown.has('links'),
    };
    const look = asked.has('design')
      ? lookOf(asked.get('design'), asked.get('palette'))
      : (settings.web ?? lookFromAccent(settings.accent));
    const nonce = request.headers.get('x-nonce');
    const document = publicDocument(source, { ...settings, web: look }, contact);
    const art = await getWebArt(user.id, document);
    if (!settings.page.photo) art.photo = null;
    return new Response(previewResumeHtml(document, look, { nonce, art }), {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'X-Robots-Tag': 'noindex, nofollow, noarchive',
      },
    });
  } catch (error) {
    return errorResponse(error, 'resume.preview_failed');
  }
}
