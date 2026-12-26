import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Icon,
  type BadgeTone,
  type IconName,
} from '@/components/ui';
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
import { CopyLine, Prompt, RemoveConnection, SetupSteps } from './ConnectControls';
import { TRY_ASKING } from './setup';

/** The Connect your AI screen, ported from the demo's screen of the same name. */

export function SetupCard({
  address,
  isLocal,
  offMessage,
  isConnected,
}: {
  address: string;
  isLocal: boolean;
  /** Set when connecting is switched off for everyone. */
  offMessage: string | null;
  isConnected: boolean;
}) {
  return (
    <Card>
      <CardHeader
        level={1}
        title="Use Rolish from your own AI assistant"
        subtitle="Rolish has a connector (an MCP server) that lets your assistant read and draft for you. Connect it once, then ask about your job hunt in plain words."
        actions={isConnected ? <Badge tone="green">Connected</Badge> : undefined}
      />
      {offMessage ? (
        <CardBody>
          <p className={styles.warn} role="status">
            <Icon name="alert" size="sm" />
            <span>{offMessage} Apps you connected earlier cannot read anything either.</span>
          </p>
        </CardBody>
      ) : (
        <>
          <CardBody className={styles.body}>
            <div className={styles.field}>
              <span className={styles.label}>Server address</span>
              <CopyLine value={address} what="Server address" />
            </div>
            <SetupSteps address={address} isLocal={isLocal} />
          </CardBody>
          <p className={styles.foot}>
            <Icon name="shield" size="sm" />
            <span>
              You approve access on a Rolish sign-in page. The assistant never gets your sign-in
              code.
            </span>
          </p>
        </>
      )}
    </Card>
  );
}

function Level({
  icon,
  title,
  text,
  items,
  extra,
  isFixed,
}: {
  icon: IconName;
  title: string;
  text: string;
  items?: readonly string[];
  extra?: ReactNode;
  isFixed?: boolean;
}) {
  return (
    <div className={[styles.level, isFixed && styles.fixed].filter(Boolean).join(' ')}>
      <span className={styles.tile}>
        <Icon name={icon} />
      </span>
      <div className={styles.levelText}>
        <h3>{title}</h3>
        <p>{text}</p>
        {items ? (
          <ul className={styles.items}>
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : null}
      </div>
      {extra}
    </div>
  );
}

export function LevelsCard() {
  return (
    <Card>
      <CardHeader
        title="What your assistant can do"
        subtitle="You choose the first two when you connect. The third is fixed."
      />
      <Level
        icon="eye"
        title="Read"
        text="Look things up. Nothing in Rolish changes."
        items={CAN_READ}
      />
      <Level
        icon="edit"
        title="Prepare"
        text="Write drafts. Each one waits for you in Rolish."
        items={CAN_DRAFT}
      />
      <Level
        icon="lock"
        title="Send"
        text="Never from the assistant. Sending, booking and paying happen only on Rolish’s own screens, when you press the button."
        extra={<Badge>Always asks you</Badge>}
        isFixed
      />
    </Card>
  );
}

export function ConnectedApps({ connections }: { connections: ConnectionView[] }) {
  return (
    <Card data-testid="connected-apps">
      <CardHeader title="Connected apps" />
      {connections.length === 0 ? (
        <EmptyState title="No app is connected">
          Apps you approve appear here, and you can remove them.
        </EmptyState>
      ) : (
        <ul className={styles.apps}>
          {connections.map((one) => (
            <li key={one.connectionId}>
              <span className={styles.tile}>
                <Icon name="plug" />
              </span>
              <div className={styles.levelText}>
                <h3>{one.name}</h3>
                <p className={styles.small}>
                  {one.canDraft ? 'Can read and draft' : 'Can only read'} · signs in through{' '}
                  {one.returnsTo}
                </p>
                <p className={styles.small}>
                  Connected {formatDay(one.connectedAt)} ·{' '}
                  {one.lastUsedAt ? `last used ${formatDayTime(one.lastUsedAt)}` : 'not used yet'}
                </p>
              </div>
              <RemoveConnection connectionId={one.connectionId} name={one.name} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const OUTCOME: Record<Exclude<CallOutcome, 'ok'>, [string, BadgeTone]> = {
  started: ['Did not finish', 'neutral'],
  refused: ['Refused', 'neutral'],
  failed: ['Failed', 'red'],
  limited: ['Over the limit', 'amber'],
};

export function ActivityCard({ activity }: { activity: ActivityView[] }) {
  return (
    <Card data-testid="assistant-activity">
      <CardHeader
        title="Activity"
        subtitle={`The last ${ACTIVITY_SHOWN} things your assistants did here. Rolish notes what was opened, not what was said.`}
      />
      {activity.length === 0 ? (
        <EmptyState title="Nothing yet">
          Ask your assistant something about your job hunt and it shows here.
        </EmptyState>
      ) : (
        <ol className={styles.activity}>
          {activity.map((one) => (
            <li key={one.id}>
              <time dateTime={one.at.toISOString()}>{formatDayTime(one.at)}</time>
              <span>
                {TOOL_LABELS[one.tool] ?? 'Tried something Rolish does not offer'}
                <span className={styles.small}> · {one.appName}</span>
              </span>
              {one.outcome !== 'ok' ? (
                <Badge tone={OUTCOME[one.outcome][1]}>{OUTCOME[one.outcome][0]}</Badge>
              ) : one.href ? (
                <Link href={one.href}>Open</Link>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export function RulesCard() {
  return (
    <>
      <Card>
        <CardHeader title="Try asking" />
        <CardBody className={styles.prompts}>
          {TRY_ASKING.map((text) => (
            <Prompt key={text} text={text} />
          ))}
          <p className={styles.small}>
            A click copies the question. Connect first, then paste it into your assistant.
          </p>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="The rule that does not change" />
        <CardBody>
          <ul className={styles.rules}>
            <li>
              <Icon name="shield" size="sm" />
              <span>Nothing is ever sent without your approval, whoever wrote the draft.</span>
            </li>
            <li>
              <Icon name="check" size="sm" />
              <span>
                Drafts from your assistant are marked, so you always know what you are reviewing.
              </span>
            </li>
            <li>
              <Icon name="info" size="sm" />
              <span>
                What your assistant reads goes to the company that runs it, under your agreement
                with them.
              </span>
            </li>
            <li>
              <Icon name="check" size="sm" />
              <span>Remove an app here at any time. Drafts already in Rolish stay as drafts.</span>
            </li>
          </ul>
        </CardBody>
      </Card>
    </>
  );
}
