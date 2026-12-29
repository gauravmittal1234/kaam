import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import {
  getMakeover,
  getResumeSettings,
  getResumeSource,
  getWebPage,
  isLinkedInWriterOn,
  pageAddressUrl,
} from '@/modules/resumes';
import { LinkedInMakeover } from '@/modules/resumes/components';
import { countToImprove } from '../review/aim-jobs';
import { readAsks } from './asks';

export const metadata: Metadata = { title: 'LinkedIn' };
export const dynamic = 'force-dynamic';

export default async function LinkedInPage() {
  const user = await requirePageUser('candidate');
  const source = await getResumeSource(user.id);
  if (!source) redirect('/resume');
  const asks = await readAsks(user.id);
  const [makeover, settings, web, toImprove] = await Promise.all([
    getMakeover(user.id, source, asks.wanted),
    getResumeSettings(user.id),
    getWebPage(user.id),
    countToImprove(user.id),
  ]);
  return (
    <LinkedInMakeover
      initial={makeover}
      facts={{
        source,
        ...asks,
        webResume: web.isLive && web.address ? pageAddressUrl(web.address) : null,
        hasLink: settings.contact.links.some((link) => link.toLowerCase().includes('linkedin.com')),
        isWriterOn: isLinkedInWriterOn(),
        toImprove,
      }}
    />
  );
}
