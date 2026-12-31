import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  Badge,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Frame,
  PageHeader,
  Stack,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import {
  drawReady,
  getApplyLink,
  getJobToApply,
  getNaukriResume,
  getReady,
  getReadyList,
  getRunsLeft,
  getYearsToAsk,
  isBareText,
  listAskedOf,
  listChoices,
  listFormAnswers,
  listLeftOut,
  listTasks,
  type TaskView,
} from '@/modules/apply';
import { placeName } from '@/modules/apply/runner-sites';
import {
  AnswersCard,
  Changes,
  DidYouApply,
  LeftOut,
  Live,
  PrepareJob,
  SendJob,
  TaskPanel,
  WhichYears,
  WordsForJob,
} from '@/modules/apply/components';
import { getAppliedForRoles } from '@/modules/pitch';
import { listPanelBrowsers } from '@/modules/panel';
import { Sheet } from '@/modules/resumes/components';
import { missingFirst } from '../set-up';
import styles from '../ready.module.css';

export const metadata: Metadata = { title: 'Ready to apply' };
export const dynamic = 'force-dynamic';

/** The site's own word, or only theirs: the two are never mixed up. */
function whoSaysSo(task: TaskView | undefined): string {
  if (task?.state !== 'applied') return 'Follow it up from Applications.';
  const place = placeName(task.sentOn);
  if (task.confirmedBy === 'site') return `Confirmed on ${place}.`;
  if (task.confirmedBy === 'email') return `Confirmed by email from ${place}.`;
  return `You told us so. We have no confirmation from ${place}.`;
}

export default async function ReadyJobPage({ params }: PageProps<'/ready/[roleId]'>) {
  const user = await requirePageUser('candidate');
  const { roleId: typed } = await params;
  const roleId = /^[1-9]\d{0,9}$/.test(typed) ? Number(typed) : 0;
  const role = roleId > 0 && roleId <= 2_147_483_647 ? await getJobToApply(user.id, roleId) : null;
  if (!role) notFound();
  const missing = await missingFirst(user.id);
  const link = await getApplyLink(user.id, roleId);
  const head = (
    <PageHeader
      isRecord
      title={role.title}
      subtitle={[role.companyName, link?.name].filter(Boolean).join(' · ')}
      back={{ href: '/ready', label: 'Ready to apply' }}
      actions={
        <ButtonLink href={`/matches/${roleId}`} variant="quiet" size="sm">
          Read the job
        </ButtonLink>
      }
    />
  );
  if (missing) {
    return (
      <Stack>
        {head}
        {missing}
      </Stack>
    );
  }

  const [applied, tasks, ready, answers, runsLeft, choices, browsers, list] = await Promise.all([
    getAppliedForRoles(user.id, [roleId]),
    listTasks(user.id),
    getReady(user.id, roleId),
    listFormAnswers(user.id),
    getRunsLeft(user.id),
    listChoices(user.id),
    listPanelBrowsers(user.id),
    getReadyList(user.id),
  ]);
  const done = applied.get(roleId);
  if (done) {
    return (
      <Stack>
        {head}
        <Card data-edge>
          <CardHeader
            title="You applied"
            subtitle={whoSaysSo(tasks.find((one) => one.roleId === roleId))}
            actions={<Badge tone="green">Applied</Badge>}
          />
          <CardBody>
            <ButtonLink href={`/tracker/${done.pitchId}`} variant="primary">
              Open the application
            </ButtonLink>
          </CardBody>
        </Card>
      </Stack>
    );
  }

  const isBare = isBareText(role.descriptionText);
  if (!ready) {
    return (
      <Stack>
        {head}
        <Frame kind="rail" right={<AnswersCard answers={answers} />}>
          {role.closedAt ? (
            <Card data-edge>
              <CardHeader title="This job is closed" />
            </Card>
          ) : (
            <PrepareJob
              roleId={roleId}
              runsLeft={runsLeft}
              isBare={isBare}
              asked={isBare ? [] : await listAskedOf(user.id, role)}
            />
          )}
        </Frame>
      </Stack>
    );
  }

  const task = tasks.find((one) => one.roleId === roleId && one.state !== 'applied') ?? null;
  const isLocked = task !== null && ['approved', 'running', 'submitting'].includes(task.state);
  const drawn = await drawReady(user.id, roleId);
  const site = list.rows.find((row) => row.roleId === roleId)?.sendsOn ?? null;
  const [naukri, years] = await Promise.all([getNaukriResume(user.id), getYearsToAsk(user.id)]);
  const isOnNaukri = (task?.site ?? site) === 'naukri' && naukri.mode === 'update';
  return (
    <Stack>
      <Live every={!isLocked ? null : task.state === 'approved' ? 10_000 : 3000} />
      {head}
      {task ? (
        <TaskPanel key={`${task.id}${task.state}`} task={task} hasBrowser={browsers.length > 0} />
      ) : ready.isOpened ? (
        <DidYouApply roleId={roleId} />
      ) : years ? (
        <WhichYears {...years} />
      ) : null}
      <Frame kind="rail" right={<AnswersCard answers={answers} />}>
        <Card data-edge>
          <CardHeader
            title="Your resume for this job"
            subtitle={
              ready.madeBy === 'ai'
                ? 'AI wrote it from your own facts. Read it once.'
                : 'Your own words, with the skills they ask for first.'
            }
            actions={
              <div className={styles.files}>
                <ButtonLink href={`/api/ready/${roleId}/pdf`} size="sm" prefetch={false} download>
                  PDF
                </ButtonLink>
                <ButtonLink href={`/api/ready/${roleId}/docx`} size="sm" prefetch={false} download>
                  Word
                </ButtonLink>
              </div>
            }
          />
          <Changes changes={ready.changes} />
          {isOnNaukri ? (
            <LeftOut roleId={roleId} lines={await listLeftOut(user.id, roleId)} />
          ) : null}
          {drawn ? (
            <div className={styles.sheet} data-testid="ready-resume">
              <Sheet {...drawn} />
            </div>
          ) : null}
          {isLocked ? null : (
            <CardBody className={styles.again}>
              {ready.isOld ? <p>Your profile has changed since.</p> : null}
              <PrepareJob roleId={roleId} runsLeft={runsLeft} isBare={isBare} isAgain />
            </CardBody>
          )}
        </Card>
        <WordsForJob roleId={roleId} why={ready.why} note={ready.note} isLocked={isLocked} />
      </Frame>
      {task || role.closedAt ? null : (
        <SendJob
          roleId={roleId}
          job={site ? { roleId, version: ready.version, site } : null}
          choices={choices}
          naukri={naukri}
          link={link}
        />
      )}
      {role.closedAt ? <p className={phone.said}>This job is closed.</p> : null}
    </Stack>
  );
}
