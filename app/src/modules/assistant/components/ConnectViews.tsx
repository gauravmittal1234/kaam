import Link from 'next/link';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  Icon,
  Popover,
  type BadgeTone,
  type IconName,
  SheetRow,
  SheetRows,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { formatDay, formatDayTime } from '@/modules/outreach/format';
import {
  ACTIVITY_SHOWN,
  CAN_DRAFT,
  CAN_READ,
  TOOL_LABELS,
  type ActivityView,
  type CallOutcome,
  type ConnectionView,
} from '../constants';
import styles from './assistant.module.css';
import { ExampleChat, Glyph, OnComputer, RemoveConnection, SetupSteps } from './ConnectControls';

/** The Connect your AI screen: the steps beside an example, the connected apps, and the limits. */

export function SetupCard({
  address,
  isLocal,
  offMessage,
  isConnected,
  email,
}: {
  address: string;
  isLocal: boolean;
  /** Set when connecting is switched off for everyone. */
  offMessage: string | null;
  isConnected: boolean;
  /** Their own address, for the steps they send to themselves. */
  email: string;
}) {
  return (
    <Card className={styles.start}>
      <div className={styles.pick}>
        {offMessage ? null : <OnComputer address={address} email={email} />}
        {offMessage ? (
          <>
            <h2>{isConnected ? 'Connect another app' : 'Which assistant do you use?'}</h2>
            <p className={styles.warn} role="status">
              <Icon name="alert" size="sm" />
              <span>{offMessage} Apps you connected earlier cannot read anything either.</span>
            </p>
          </>
        ) : (
          <SheetRow icon="text" title="See the steps">
            <div className={styles.inSheet}>
              <h2>{isConnected ? 'Connect another app' : 'Which assistant do you use?'}</h2>
              <SetupSteps address={address} isLocal={isLocal} />
            </div>
          </SheetRow>
        )}
      </div>
      <SheetRow icon="chat" title="See an example">
        <ExampleChat />
      </SheetRow>
    </Card>
  );
}

const LEVELS: { icon: IconName; title: string; text: string; items?: readonly string[] }[] = [
  { icon: 'eye', title: 'Read', text: 'Looks things up for you.', items: CAN_READ },
  {
    icon: 'edit',
    title: 'Prepare',
    text: 'Drafts that wait for you.',
    items: CAN_DRAFT,
  },
  { icon: 'lock', title: 'Never send', text: 'Sending, booking and paying need your press here.' },
];

/** What an assistant may do, and the one thing it never can. */
export function LevelsCard() {
  return (
    <SheetRows>
      <SheetRow icon="shield" title="What it can do" value="It never sends">
        <Card>
          <ul className={styles.levels}>
            {LEVELS.map((level) => (
              <li key={level.title} data-never={level.items ? undefined : ''}>
                <span className={styles.tile}>
                  <Icon name={level.icon} />
                </span>
                <h2>{level.title}</h2>
                <p>{level.text}</p>
                {level.items ? (
                  <Popover label="See all" title={`${level.title}, if you allow it`}>
                    <ul>
                      {level.items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </Popover>
                ) : null}
              </li>
            ))}
          </ul>
          <p className={styles.foot}>
            <Icon name="shield" size="sm" />
            <span>
              You approve access on a Rolish page, and the assistant never gets your sign-in code.
              What it reads goes to the company that runs it, under your agreement with them.
            </span>
          </p>
        </Card>
      </SheetRow>
    </SheetRows>
  );
}

export function ConnectedApps({ connections }: { connections: ConnectionView[] }) {
  if (connections.length === 0)
    return (
      <p className={styles.none} data-testid="connected-apps">
        <i aria-hidden="true" />
        No app is connected
      </p>
    );
  return (
    <Card data-testid="connected-apps">
      <CardHeader title="Connected" />
      <ul className={styles.apps}>
        {connections.map((one) => (
          <li key={one.connectionId}>
            <Glyph of="app" />
            <div className={styles.about}>
              <h3>{one.name}</h3>
              <p className={styles.small}>
                {one.lastUsedAt ? `last used ${formatDayTime(one.lastUsedAt)}` : 'not used yet'}
                <span className={phone.wide}> · connected {formatDay(one.connectedAt)}</span>
              </p>
              <p className={`${styles.small} ${phone.wide}`}>Signs in through {one.returnsTo}</p>
            </div>
            <Badge tone="green">
              <span className={phone.wide}>Can </span>
              {one.canDraft ? 'read and draft' : 'only read'}
            </Badge>
            <RemoveConnection connectionId={one.connectionId} name={one.name} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

const OUTCOME: Record<Exclude<CallOutcome, 'ok'>, [string, BadgeTone]> = {
  started: ['Did not finish', 'neutral'],
  refused: ['Refused', 'neutral'],
  failed: ['Failed', 'red'],
  limited: ['Over the limit', 'amber'],
};

/** More than this and the rest waits behind a press. */
const FIRST_SHOWN = 6;

export function ActivityCard({ activity }: { activity: ActivityView[] }) {
  const rest = activity.slice(FIRST_SHOWN);
  return (
    <Card data-testid="assistant-activity">
      <CardHeader
        title="What it did"
        actions={
          <Popover isIconOnly label="About this list">
            The last {ACTIVITY_SHOWN} things your assistants did here. Rolish notes what was opened,
            not what was said. Drafts from an assistant are marked as its own.
          </Popover>
        }
      />
      {activity.length === 0 ? (
        <EmptyState title="Nothing yet" icon="clock">
          Ask your assistant something about your job hunt and it shows here.
        </EmptyState>
      ) : (
        <>
          <ol className={styles.activity}>{activity.slice(0, FIRST_SHOWN).map(row)}</ol>
          {rest.length > 0 ? (
            <details className={styles.rest}>
              <summary>
                Show {rest.length} more
                <Icon name="down" size="sm" />
              </summary>
              <ol className={styles.activity}>{rest.map(row)}</ol>
            </details>
          ) : null}
        </>
      )}
    </Card>
  );
}

function row(one: ActivityView) {
  return (
    <li key={one.id} data-outcome={one.outcome}>
      <span>
        {TOOL_LABELS[one.tool] ?? 'Tried something Rolish does not offer'}
        <span className={styles.small}>
          {one.appName} · <time dateTime={one.at.toISOString()}>{formatDayTime(one.at)}</time>
        </span>
      </span>
      {one.outcome !== 'ok' ? (
        <Badge tone={OUTCOME[one.outcome][1]}>{OUTCOME[one.outcome][0]}</Badge>
      ) : one.href ? (
        <Link href={one.href}>Open</Link>
      ) : null}
    </li>
  );
}
