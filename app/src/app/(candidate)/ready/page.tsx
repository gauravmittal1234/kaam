import type { Metadata } from 'next';
import Link from 'next/link';
import { ButtonLink, Card, CardHeader, Icon, Stack, Tucked, type IconName } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  getNaukriResume,
  getReadyList,
  getRunsLeft,
  listChoices,
  listFormAnswers,
} from '@/modules/apply';
import { AskNaukriResume, Live, PutItBack, ReadyBoard } from '@/modules/apply/components';
import { getCompanyLogos } from '@/modules/companies';
import { JobsHead } from '@/modules/job-search/components';
import { listPanelBrowsers } from '@/modules/panel';
import { missingFirst } from './set-up';
import styles from './ready.module.css';

export const metadata: Metadata = { title: 'Ready to apply' };
export const dynamic = 'force-dynamic';

export default async function ReadyPage() {
  const user = await requirePageUser('candidate');
  const missing = await missingFirst(user.id);
  if (missing) {
    return (
      <Stack>
        <JobsHead current="ready" />
        {missing}
      </Stack>
    );
  }
  const [list, runsLeft, choices, answers, browsers, naukri] = await Promise.all([
    getReadyList(user.id),
    getRunsLeft(user.id),
    listChoices(user.id),
    listFormAnswers(user.id),
    listPanelBrowsers(user.id),
    getNaukriResume(user.id),
  ]);
  const logos = await getCompanyLogos(list.rows.map(({ companyId }) => companyId));
  const states = list.rows.flatMap(({ task }) => (task ? [task.state] : []));
  const isBusy = states.some((state) => state === 'running' || state === 'submitting');
  const empty = answers.filter(({ value }) => value === null).length;
  const on = choices.filter(({ isOn }) => isOn).length;
  const setUp: SetUpProps[] = [
    {
      href: '/ready/sites',
      icon: 'link',
      title: 'Job sites',
      value: on > 0 ? 'Applying is on' : 'Choose',
      isDone: on > 0,
    },
    {
      href: '/ready/answers',
      icon: 'text',
      title: 'Answers for forms',
      value: empty > 0 ? `${empty} missing` : 'Done',
      isDone: empty === 0,
    },
    {
      href: '/network/side-panel',
      icon: 'plug',
      title: 'Your Chrome',
      value: browsers.length > 0 ? 'Connected' : 'Connect',
      isDone: browsers.length > 0,
    },
  ];
  const done = setUp.filter(({ isDone }) => isDone).length;
  return (
    <Stack>
      <Live every={isBusy ? 4000 : states.includes('approved') ? 15_000 : null} />
      <JobsHead
        current="ready"
        subtitle={list.appliedToday > 0 ? `${list.appliedToday} applied today` : undefined}
        actions={
          <Tucked icon="plus" label="Add a job">
            <ButtonLink href="/ready/add">
              <Icon name="plus" size="sm" />
              Add a job
            </ButtonLink>
            <ButtonLink href="/ready/add?from=email">
              <Icon name="text" size="sm" />
              From an email
            </ButtonLink>
          </Tucked>
        }
      />
      <ReadyBoard
        rows={list.rows.map((row) => ({ ...row, logo: logos.get(row.companyId) ?? null }))}
        sites={list.sites}
        runsLeft={runsLeft}
        hasBrowser={browsers.length > 0}
        aside={
          <Card data-edge>
            <CardHeader title="Set up once" actions={<Progress done={done} of={setUp.length} />} />
            <ul className={styles.links}>
              {setUp.map((one) => (
                <SetUp key={one.href} {...one} />
              ))}
            </ul>
          </Card>
        }
      >
        {naukri.state === 'failed' ? <PutItBack view={naukri} /> : null}
        {naukri.mode === null && choices.some(({ group, isOn }) => group === 'naukri' && isOn) ? (
          <AskNaukriResume view={naukri} />
        ) : null}
      </ReadyBoard>
    </Stack>
  );
}

interface SetUpProps {
  href: string;
  icon: IconName;
  title: string;
  value: string;
  isDone: boolean;
}

function SetUp({ href, icon, title, value, isDone }: SetUpProps) {
  return (
    <li>
      <Link href={href} data-done={isDone || undefined}>
        <i>
          <Icon name={isDone ? 'check' : icon} size="sm" />
        </i>
        <span>
          <b>{title}</b>
          <small>{value}</small>
        </span>
        <Icon name="next" size="sm" />
      </Link>
    </li>
  );
}

function Progress({ done, of }: { done: number; of: number }) {
  return (
    <span className={styles.progress}>
      {done} of {of} done
    </span>
  );
}
