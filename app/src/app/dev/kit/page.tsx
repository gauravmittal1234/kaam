import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Shell } from '@/components/shell/Shell';
import type { NavLink } from '@/components/shell/NavTabs';
import { TopBar } from '@/components/shell/TopBar';
import {
  ActionBar,
  Avatar,
  Bars,
  Board,
  BoardCard,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  DateMark,
  DocumentView,
  Popover,
  ProgressRing,
  ProgressStrip,
  RangeBar,
  RecordList,
  RecordRow,
  RowSkeleton,
  Segmented,
  Sparkline,
  Stack,
  SuccessMark,
  Tabs,
} from '@/components/ui';
import { getConfig } from '@/lib/config';
import { signOutNobody } from './actions';
import { ComposerSample, OverlaySamples, ReorderSample, StepSample } from './samples';

export const metadata: Metadata = { title: 'Kit', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const PEOPLE = [
  { id: 1, name: 'Asha Sample', role: 'Product manager', pitches: 12, days: 3 },
  { id: 2, name: 'Dev Placeholder', role: 'Designer', pitches: 4, days: 21 },
  { id: 3, name: 'Leena Placeholder', role: 'Data analyst', pitches: 108, days: 1 },
];
/** More sections than a phone has room for, as on the staff desk. */
const SECTIONS: NavLink[] = [
  { href: '/dev/kit', label: 'Desk', icon: 'home' },
  { href: '#groups', label: 'Groups', icon: 'flag' },
  { href: '#companies', label: 'Companies', icon: 'briefcase', badge: 2 },
  { href: '#insiders', label: 'Insiders', icon: 'people' },
  { href: '#pages', label: 'Web pages', icon: 'link', badge: 12 },
  { href: '#waitlist', label: 'Waitlist', icon: 'user' },
  { href: '#log', label: 'Log', icon: 'text' },
];
const SOMEONE = {
  displayName: 'A Person With A Rather Long Name (fictional)',
  email: 'somebody.with.a.very.long.address@candidates-of-example.example',
  roleLabel: 'Staff',
};
const VIEWS = ['parts', 'document', 'step', 'bar'] as const;

/**
 * Development only: every shared part with fictional content, to look at and for the browser
 * tests (`e2e/kit.spec.ts`). In production this page does not exist.
 */
export default async function KitPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const config = getConfig();
  if (!config.devToolsEnabled) notFound();
  const asked = (await searchParams).view;
  const view = VIEWS.find((item) => item === asked) ?? 'parts';
  return (
    <>
      <TopBar
        appName={config.appName}
        homeHref="/"
        {...(asked === 'sections'
          ? { links: SECTIONS, user: SOMEONE, signOut: signOutNobody }
          : {})}
      />
      <Shell tabs={asked === 'sections'}>
        {view === 'parts' ? <Parts /> : null}
        {view === 'document' ? <DocumentSample /> : null}
        {view === 'step' ? <StepSample /> : null}
        {view === 'bar' ? (
          <Stack>
            <h1>A long page</h1>
            <LongText />
            <ActionBar note="Goes to one person.">
              <ButtonLink href="/dev/kit">Go back</ButtonLink>
              <Button variant="primary">Send</Button>
            </ActionBar>
          </Stack>
        ) : null}
      </Shell>
    </>
  );
}

function Parts() {
  return (
    <Stack>
      <h1>Kit</h1>
      <Segmented
        label="View"
        current="parts"
        options={VIEWS.map((value) => ({
          value,
          label: value[0]?.toUpperCase() + value.slice(1),
          href: `/dev/kit?view=${value}`,
        }))}
      />
      <Card>
        <CardHeader title="Buttons and overlays" />
        <CardBody>
          <OverlaySamples />
          <Popover title="How this works">
            <p>A few words that not everybody needs.</p>
          </Popover>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Charts" />
        <CardBody>
          <Stack>
            <Bars
              label="Applicants by stage"
              items={[
                { key: 'a', label: 'New', value: 24, isMain: true },
                { key: 'b', label: 'Shortlisted', value: 9 },
                { key: 'c', label: 'Interview', value: 3 },
                { key: 'd', label: 'Offer', value: 0 },
              ]}
            />
            <RangeBar
              label="Pay a year"
              low={24}
              high={32}
              marker={{ value: 28, label: 'You asked' }}
              format={(value) => `₹${value} lakh`}
            />
            <RangeBar
              label="Pay a year"
              low={24}
              high={32}
              marker={{ value: 36, label: 'You asked' }}
              format={(value) => `₹${value} lakh`}
            />
            <ProgressStrip label="Step 2 of 4" value={2} of={4} isLabelShown />
            <ProgressStrip label="37 of 50 calls used" value={37} of={50} isLabelShown />
            <div>
              <ProgressRing label="Profile" value={3} of={5} text="3/5" size={96} />
              <ProgressRing label="Fit" value={82} of={100} tone="green" />
              <ProgressRing label="Fit" value={0} of={100} size={40} />
              <Sparkline label="Applicants, last 8 days" points={[1, 0, 3, 2, 6, 4, 8, 7]} />
              <SuccessMark size="lg" />
            </div>
          </Stack>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Rows" />
        <RecordList label="People">
          <RecordRow
            href="#a"
            picture={<Avatar name="Asha Sample" />}
            title="Asha Sample"
            detail="A quiet line that is cut and never wraps, however much somebody has written in it"
            value="9:12 am"
            count={2}
          />
          <RecordRow
            href="#b"
            picture={<Avatar name="Dev Placeholder" />}
            title="Dev Placeholder"
            detail="Designer"
            value="To answer"
            valueTone="needs"
            isCurrent
          />
          <RecordRow
            picture={<DateMark day="14" month="Jan" />}
            title="Mock interview"
            detail="45 minutes, video call"
            value="₹1,200"
            valueTone="strong"
            action={<Button size="sm">Book</Button>}
          />
        </RecordList>
        <RowSkeleton rows={2} />
      </Card>
      <Card>
        <CardHeader title="Table" />
        <DataTable
          caption="People"
          rows={PEOPLE}
          rowKey={(row) => row.id}
          rowHref={(row) => `#person-${row.id}`}
          columns={[
            { key: 'name', header: 'Name', cell: (row) => row.name, onPhone: 'title' },
            { key: 'role', header: 'Role', cell: (row) => row.role, onPhone: 'detail' },
            {
              key: 'pitches',
              header: 'Pitches',
              isNumber: true,
              cell: (row) => row.pitches,
              sort: { href: '?sort=pitches', now: 'descending' },
              onPhone: 'value',
            },
            { key: 'days', header: 'Days', isNumber: true, cell: (row) => row.days },
          ]}
        />
      </Card>
      <Tabs
        label="Stage"
        current="offer"
        options={['New', 'Shortlisted', 'Interview', 'Offer', 'Hired', 'Closed'].map((label) => ({
          value: label.toLowerCase(),
          label,
          href: '#tabs',
          count: label.length,
        }))}
      />
      <Board
        label="People by stage"
        columns={['New', 'Shortlisted', 'Interview', 'Offer'].map((title, index) => ({
          key: title,
          title,
          count: index === 1 ? 0 : 1,
          isYours: index === 0,
          children: (
            <BoardCard
              picture={<Avatar name="Asha Sample" size="sm" />}
              title={<a href="#card">Asha Sample</a>}
              detail="One idea for the team"
              foot="27 Dec"
            />
          ),
        }))}
      />
      <ReorderSample />
      <Card>
        <CardBody>
          <ComposerSample />
        </CardBody>
      </Card>
    </Stack>
  );
}

function LongText() {
  return (
    <Card>
      <CardBody>
        {Array.from({ length: 24 }, (_, index) => (
          <p key={index}>
            Paragraph {index + 1}. Fictional words to fill the page, so that the bar at the foot has
            something to stand over.
          </p>
        ))}
      </CardBody>
    </Card>
  );
}

function DocumentSample() {
  return (
    <DocumentView
      note="Goes to one person."
      action={<Button variant="primary">Approve and send</Button>}
      rail={[
        { key: 'people', icon: 'people', label: 'People', count: 2, content: <p>Two people.</p> },
        { key: 'proof', icon: 'check', label: 'Proof', isYours: true, content: <p>Proof.</p> },
        { key: 'files', icon: 'file', label: 'Files', content: <p>Files.</p> },
      ]}
    >
      <LongText />
    </DocumentView>
  );
}
