import type { Metadata } from 'next';
import { Card, EmptyState, Frame, PageHeader, Stack, Wide } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { getCompany } from '@/modules/companies';
import { listLinkedIds } from '@/modules/company-pages';
import { isPitchDraftingOn } from '@/modules/pitch';
import { getConfirmedProfile, getPreferences } from '@/modules/profile';
import { HowItGoes, WriteToCompany } from '@/modules/reach/components';
import { SetUpLink } from '../../SetUpLink';

export const metadata: Metadata = { title: 'Write to a company' };
export const dynamic = 'force-dynamic';

export default async function WriteToCompanyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  // From the page of a company: it is chosen already.
  const asked = Number((await searchParams).company);
  const company = (await listLinkedIds()).has(asked) ? await getCompany(asked) : null;
  const [profile, wants] = await Promise.all([
    getConfirmedProfile(user.id),
    getPreferences(user.id),
  ]);
  return (
    <Stack className={phone.sections}>
      <PageHeader
        title="Write to a company"
        subtitle="Like a company that has no job posted for you? Write to it with an idea."
        back={{ href: '/matches', label: 'Jobs for you' }}
      />
      {!profile ? (
        <Card data-edge>
          <EmptyState
            art="resume"
            title="Your profile isn't confirmed yet"
            tall
            action={<SetUpLink userId={user.id} />}
          >
            <Wide>A pitch is written only from what you confirmed. Add your resume first.</Wide>
          </EmptyState>
        </Card>
      ) : !isPitchDraftingOn() ? (
        <Card data-edge>
          <EmptyState art="draft" title="Drafting is switched off right now" tall>
            <Wide>
              <Wide>Nothing is wrong on your side. Try again later.</Wide>
            </Wide>
          </EmptyState>
        </Card>
      ) : (
        <Frame
          kind="rail"
          right={
            <div className={phone.wide}>
              <HowItGoes
                title="What happens"
                steps={[
                  'We read the company’s own website.',
                  'The pitch says what you noticed, what you would do first and what you have done before.',
                  'It says plainly that you are not answering a job post.',
                  'You read it, choose who gets it and press Send yourself.',
                ]}
              />
            </div>
          }
        >
          <WriteToCompany
            wanted={wants.roleTitles.slice(0, 1)}
            company={
              company && {
                id: company.id,
                name: company.name,
                websiteDomain: company.websiteDomain,
              }
            }
          />
        </Frame>
      )}
    </Stack>
  );
}
