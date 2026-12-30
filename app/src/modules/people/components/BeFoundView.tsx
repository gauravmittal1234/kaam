import type { ReactNode } from 'react';
import { ButtonLink, Card, CardHeader, Icon, PageHeader, Stack } from '@/components/ui';
import { noticeText } from '@/lib/shared-facts';
import type { Finding } from '../finding';
import type { OwnInvitation } from '../invitations';
import { SAMPLE_CARD } from '../sample-person';
import { FindingSwitch, HiddenFrom, NoticeSwitch } from './BeFound';
import { PersonView } from './PersonView';
import styles from './be-found.module.css';

const NEVER = ['Your name or photo', 'Your email or phone', 'Where you work or worked', 'Your pay'];

/** Being found: the switch, exactly what a hiring team sees, and whom it is hidden from. */
export function BeFoundView({
  finding,
  invitations,
  setUp,
  vouches,
}: {
  finding: Finding;
  invitations: OwnInvitation[];
  /** The way to a confirmed profile, while there is none. */
  setUp: ReactNode;
  /** What hiring teams wrote about them, to decide on. */
  vouches?: ReactNode;
}) {
  const { card, isOn, views, isNoticeShown, noticeDays, employers, mailDomain, blocked, earlier } =
    finding;
  const waiting = invitations.filter((item) => item.needsAnswer).length;
  return (
    <Stack>
      <PageHeader
        title="Be found"
        subtitle="Hiring teams look for people for a real role and write to you first. They learn your name only if you say yes."
      />
      {vouches}
      <div className={styles.page}>
        <div className={styles.side}>
          <Card className={styles.block}>
            {card ? (
              <FindingSwitch isOn={isOn} />
            ) : (
              <div className={styles.noProfile}>
                <h2>Your profile comes first</h2>
                <p>
                  What a hiring team sees is made from the profile you confirm, and nothing else.
                </p>
                {setUp}
              </div>
            )}
            {isOn ? (
              <dl className={styles.figures} data-testid="finding-figures">
                <div>
                  <dt>{views.teams === 1 ? 'team' : 'teams'} opened your card in 30 days</dt>
                  <dd>{views.teams}</dd>
                </div>
                <div>
                  <dt>{invitations.length === 1 ? 'invitation' : 'invitations'} so far</dt>
                  <dd>{invitations.length}</dd>
                </div>
                {invitations[0] ? (
                  <ButtonLink href={`/messages/invitations/${invitations[0].invitationId}`}>
                    {waiting > 0 ? `${waiting} to answer` : 'See the newest'}
                  </ButtonLink>
                ) : null}
              </dl>
            ) : null}
          </Card>
          <Card className={styles.block}>
            <h2>Never shown to these companies</h2>
            <p className={styles.sub}>We match the name and the email domain of the team.</p>
            <HiddenFrom
              always={[...employers, ...(mailDomain ? [`Anyone at ${mailDomain}`] : [])]}
              blocked={blocked}
              earlier={earlier}
            />
          </Card>
        </div>
        <Card className={styles.preview} data-testid="finding-preview">
          <CardHeader
            title="What a hiring team sees"
            subtitle={
              card
                ? 'All of it. Your job titles are put in plain words, so they give no company away.'
                : 'A made-up person. Yours is made from your own profile.'
            }
          />
          <div className={styles.paper}>
            <PersonView card={card ?? SAMPLE_CARD} isSample={!card} headingLevel={3} />
          </div>
          {card && noticeDays !== null ? (
            <div className={styles.option}>
              <NoticeSwitch isOn={isNoticeShown} text={noticeText(noticeDays)} />
            </div>
          ) : null}
          <div className={styles.never}>
            <h3>Never on it</h3>
            <ul>
              {NEVER.map((each) => (
                <li key={each}>
                  <Icon name="lock" size="sm" />
                  {each}
                </li>
              ))}
            </ul>
            {card ? (
              <ButtonLink href="/profile" size="sm" variant="quiet">
                Something wrong? Change your profile
              </ButtonLink>
            ) : null}
          </div>
        </Card>
      </div>
    </Stack>
  );
}
