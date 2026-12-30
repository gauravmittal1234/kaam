import type { Metadata } from 'next';
import { Frame, PageHeader, Stack } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { indiaDate, writeDay } from '@/lib/india-time';
import { getAlertMail, getReadyList, listChoices, listOwnSites } from '@/modules/apply';
import { AlertMail, SendingChoices, SiteList } from '@/modules/apply/components';
import { missingFirst } from '../set-up';

export const metadata: Metadata = { title: 'Job sites' };
export const dynamic = 'force-dynamic';

export default async function SitesPage() {
  const user = await requirePageUser('candidate');
  const missing = await missingFirst(user.id);
  const [list, choices, mine, alerts] = missing
    ? [null, [], [], null]
    : await Promise.all([
        getReadyList(user.id),
        listChoices(user.id),
        listOwnSites(user.id),
        getAlertMail(user.id),
      ]);
  return (
    <Stack className={phone.sections}>
      <PageHeader
        title="Job sites"
        subtitle="Rolish never asks for your password to any of them."
        back={{ href: '/ready', label: 'Ready to apply' }}
      />
      {missing ?? (
        <Frame
          kind="work"
          right={
            <>
              <SendingChoices
                mine={mine}
                choices={choices.map(({ chosenAt, ...choice }) => ({
                  ...choice,
                  since: chosenAt ? writeDay(indiaDate(chosenAt)) : null,
                }))}
              />
              {alerts ? <AlertMail {...alerts} /> : null}
            </>
          }
        >
          <SiteList sites={list?.sites ?? []} mine={mine} />
        </Frame>
      )}
    </Stack>
  );
}
