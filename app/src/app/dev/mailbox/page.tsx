import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { listDevMail } from '@/adapters/notify/dev-mailbox';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { Badge, Card, CardHeader, EmptyState } from '@/components/ui';
import { getConfig } from '@/lib/config';
import styles from './Mailbox.module.css';

export const metadata: Metadata = { title: 'Dev mailbox', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/**
 * Development only: the notices the app would have emailed, newest first.
 * In production this page does not exist.
 */
export default async function DevMailboxPage() {
  const config = getConfig();
  if (!config.devToolsEnabled) notFound();
  const messages = await listDevMail({ limit: 50 });
  return (
    <>
      <TopBar appName={config.appName} homeHref="/" />
      <Shell>
        <Card>
          <CardHeader level={1} title="Dev mailbox" subtitle="Newest first, last 50" />
          <p className={styles.banner}>Development only. Nothing here was sent to anyone.</p>
          {messages.length === 0 ? (
            <EmptyState title="No messages yet">
              Ask for a sign-in code and it will appear here.
            </EmptyState>
          ) : (
            <ul className={styles.list}>
              {messages.map((message) => (
                <li
                  key={message.id}
                  className={styles.item}
                  data-testid="dev-mail"
                  data-to={message.toAddress}
                >
                  <div className={styles.head}>
                    <span className={styles.to}>{message.toAddress}</span>
                    <Badge>{message.channel}</Badge>
                    <time className="xs mute num" dateTime={message.createdAt.toISOString()}>
                      {message.createdAt.toISOString().replace('T', ' ').slice(0, 19)} UTC
                    </time>
                  </div>
                  <div className={styles.subject}>{message.subject}</div>
                  <div className={styles.body} data-testid="dev-mail-body">
                    {message.body}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </Shell>
    </>
  );
}
