import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { writeMoment } from '@/lib/india-time';
import {
  getResumeSettings,
  getResumeSource,
  getWebArt,
  getWebPage,
  pageAddressUrl,
  suggestAddress,
} from '@/modules/resumes';
import { publicDocument } from '@/modules/resumes/public-copy';
import { WebPageManager } from '@/modules/resumes/components';
import { countToImprove } from '../review/aim-jobs';

export const metadata: Metadata = { title: 'Web resume' };
export const dynamic = 'force-dynamic';

export default async function WebResumePage() {
  const user = await requirePageUser('candidate');
  const source = await getResumeSource(user.id);
  if (!source) redirect('/resume');
  const [settings, state] = await Promise.all([getResumeSettings(user.id), getWebPage(user.id)]);
  const { grievanceOfficer, invitedEmails } = getConfig();
  return (
    <>
      <WebPageManager
        // What was published is where the form starts again.
        key={`${state.address}-${state.publishedAt?.getTime()}`}
        source={source}
        settings={settings}
        state={state}
        suggested={state.address ? '' : await suggestAddress(source.fullName)}
        base={pageAddressUrl('')}
        publishedOn={state.publishedAt ? writeMoment(state.publishedAt) : null}
        reportTo={grievanceOfficer?.email ?? null}
        toImprove={await countToImprove(user.id)}
        ownEmail={user.email}
        art={await getWebArt(user.id, publicDocument(source, settings, state.contact))}
        canBeListed={invitedEmails === null}
      />
      <p>
        <span className={phone.wide}>Want one that answers a single job? </span>
        <Link href="/job-pages">Pages for a job</Link>
      </p>
    </>
  );
}
