import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { listDevMailbox } from '@/adapters/mail/dev-mailbox';
import { listDevMail } from '@/adapters/notify/dev-mailbox';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { Badge, Card, CardHeader, EmptyState, Frame, PageHeader } from '@/components/ui';
import { getConfig } from '@/lib/config';
import styles from './Mailbox.module.css';
import { SimulateReply } from './SimulateReply';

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
  const outreach = config.adapters.mail === 'dev' ? await listDevMailbox({ limit: 50 }) : null;
  return (
    <>
      <TopBar appName={config.appName} homeHref="/" />
      <Shell>
        <Frame kind="single">
          <PageHeader
            title="Dev mailbox"
            subtitle="Development only. Nothing here was sent to anyone."
          />
          <Card>
            <CardHeader title="From Rolish" subtitle="Newest first, last 50." />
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
          {outreach ? (
            <Card>
              <CardHeader
                title="Candidate mail"
                subtitle="What candidates sent through the development mailbox, and simulated replies. Newest first, last 50."
              />
              {outreach.length === 0 ? (
                <EmptyState title="No candidate mail yet">
                  Approve a pitch and press Send. The email will appear here.
                </EmptyState>
              ) : (
                <ul className={styles.list}>
                  {outreach.map((mail) => (
                    <li
                      key={mail.id}
                      className={styles.item}
                      data-testid="dev-sent-mail"
                      data-direction={mail.direction}
                      data-to={mail.to.join(',')}
                    >
                      <div className={styles.head}>
                        <Badge tone={mail.direction === 'out' ? 'indigo' : 'green'}>
                          {mail.direction === 'out' ? 'Sent' : 'Simulated reply'}
                        </Badge>
                        <span className={styles.to}>
                          {mail.direction === 'out'
                            ? `To ${mail.to.join(', ')}`
                            : `From ${mail.fromAddress}`}
                        </span>
                        {mail.cc.length > 0 ? <span>CC {mail.cc.join(', ')}</span> : null}
                        {mail.isBounce ? <Badge tone="red">bounce</Badge> : null}
                        {mail.isAutoSubmitted ? <Badge>auto-reply</Badge> : null}
                        <time className="xs mute num" dateTime={mail.createdAt.toISOString()}>
                          {mail.createdAt.toISOString().replace('T', ' ').slice(0, 19)} UTC
                        </time>
                      </div>
                      <div className={styles.subject}>{mail.subject}</div>
                      <div className={styles.body} data-testid="dev-sent-body">
                        {mail.body}
                      </div>
                      {mail.attachments.length > 0 ? (
                        <div className="xs mute" data-testid="dev-sent-attachments">
                          Attachments:{' '}
                          {mail.attachments
                            .map(
                              (file) =>
                                `${file.filename} (${file.contentType}, ${file.size} bytes)`,
                            )
                            .join(', ')}
                        </div>
                      ) : null}
                      {mail.direction === 'out' && config.devToolsEnabled ? (
                        <SimulateReply sentId={mail.id} />
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}
        </Frame>
      </Shell>
    </>
  );
}
