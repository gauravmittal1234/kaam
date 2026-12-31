import type { Metadata } from 'next';
import { Frame, PageHeader, Stack } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { indiaDate, writeNearDay } from '@/lib/india-time';
import {
  getAlertMail,
  getNaukriResume,
  getReadyList,
  listChoices,
  listOwnSites,
} from '@/modules/apply';
import { AlertMail, Live, SiteList } from '@/modules/apply/components';
import { listPanelBrowsers } from '@/modules/panel';
import { missingFirst } from '../set-up';

export const metadata: Metadata = { title: 'Job sites' };
export const dynamic = 'force-dynamic';

export default async function SitesPage({ searchParams }: PageProps<'/ready/sites'>) {
  const user = await requirePageUser('candidate');
  const { site } = await searchParams;
  const missing = await missingFirst(user.id);
  return (
    <Stack className={phone.sections}>
      <Frame kind="single">
        <PageHeader
          title="Job sites"
          subtitle="Rolish never asks for your password to any of them."
          back={{ href: '/ready', label: 'Ready to apply' }}
        />
        {missing ?? <Sites userId={user.id} opens={typeof site === 'string' ? site : null} />}
      </Frame>
    </Stack>
  );
}

async function Sites({ userId, opens }: { userId: number; opens: string | null }) {
  const [list, choices, mine, alerts, naukri, browsers] = await Promise.all([
    getReadyList(userId),
    listChoices(userId),
    listOwnSites(userId),
    getAlertMail(userId),
    getNaukriResume(userId),
    listPanelBrowsers(userId),
  ]);
  const isMoving = naukri.isRunning || naukri.trial === 'asked';
  return (
    <>
      <Live every={isMoving ? 4000 : naukri.state === 'job' ? 10_000 : null} />
      <SiteList
        sites={list.sites}
        mine={mine}
        naukri={naukri}
        hasBrowser={browsers.length > 0}
        opens={opens}
        choices={choices.map(({ chosenAt, ...choice }) => ({
          ...choice,
          since: chosenAt ? writeNearDay(indiaDate(chosenAt)) : null,
        }))}
      />
      {alerts ? <AlertMail {...alerts} /> : null}
    </>
  );
}
