import { Avatar, Badge, ButtonLink, Card, CardHeader, Icon } from '@/components/ui';
import type { ConfirmedProfile, Preferences, Provenance, VoiceIntroSummary } from '../types';
import { VoiceIntro } from './VoiceIntro';
import styles from './profile.module.css';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const when = (year: number | null, month: number | null) =>
  year === null ? null : month ? `${MONTHS[month - 1]} ${year}` : String(year);

/** "Mar 2022 to now", "2014 to 2018", or null when no dates are known. */
export function period(
  start: string | null,
  end: string | null,
  isCurrent: boolean,
): string | null {
  const finish = isCurrent ? 'now' : end;
  if (start && finish) return `${start} to ${finish}`;
  if (start) return `From ${start}`;
  if (finish) return isCurrent ? 'Current' : `Until ${finish}`;
  return null;
}

/** Where a line came from: the resume quote behind a disclosure, or "added by you". */
function Origin({ item }: { item: Provenance }) {
  if (item.origin === 'candidate') return <span className={styles.own}>Added by you</span>;
  if (!item.sourceQuote) return <span className={styles.own}>From your resume</span>;
  return (
    <details className={styles.quote}>
      <summary>From your resume</summary>
      <p className={styles.source}>“{item.sourceQuote}”</p>
    </details>
  );
}

export interface ProfileViewProps {
  profile: ConfirmedProfile;
  preferences: Preferences;
  voiceIntro: VoiceIntroSummary | null;
  /** A newer resume has been read and is waiting to be checked. */
  hasPendingResume: boolean;
}

/** The candidate's own confirmed profile. Never rendered for anyone else in this phase. */
export function ProfileView({
  profile,
  preferences,
  voiceIntro,
  hasPendingResume,
}: ProfileViewProps) {
  return (
    <div className={styles.twoCol}>
      <div className={styles.stack}>
        {hasPendingResume ? (
          <div className={styles.notice}>
            <Icon name="file" />
            <div>
              <b>A new resume is waiting for you to check.</b>
              Your profile stays as it is until you confirm it.{' '}
              <a href="/onboarding" className="b">
                Check it now
              </a>
            </div>
          </div>
        ) : null}
        <Card>
          <div className={styles.hero}>
            <Avatar name={profile.fullName} size="lg" />
            <div className={styles.heroText}>
              <h1>{profile.fullName}</h1>
              {profile.headline ? <p>{profile.headline}</p> : null}
              {profile.location ? <p className="mute">{profile.location}</p> : null}
              {profile.summary ? <p className={styles.summary}>{profile.summary}</p> : null}
            </div>
            <ButtonLink href="/profile/edit" variant="quiet" size="sm">
              <Icon name="edit" size="sm" />
              Edit
            </ButtonLink>
          </div>
        </Card>

        <Card>
          <CardHeader title="Experience" />
          <div className={styles.section}>
            {profile.experience.length === 0 ? (
              <p className={styles.small}>
                No jobs added yet. <a href="/profile/edit">Add your experience</a>
              </p>
            ) : (
              profile.experience.map((entry) => {
                const dates = period(
                  when(entry.startYear, entry.startMonth),
                  when(entry.endYear, entry.endMonth),
                  entry.isCurrent,
                );
                return (
                  <article key={entry.id} className={styles.item}>
                    <h3 className={styles.itemTitle}>
                      {entry.title} · {entry.company}
                      {entry.isCurrent ? <Badge tone="green">Current</Badge> : null}
                    </h3>
                    <p className={styles.itemMeta}>
                      {[dates, entry.location].filter(Boolean).join(' · ')}
                    </p>
                    <Origin item={entry} />
                    {entry.highlights.length > 0 ? (
                      <ul className={styles.bullets}>
                        {entry.highlights.map((highlight) => (
                          <li key={highlight.id}>
                            {highlight.text}
                            <Origin item={highlight} />
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </article>
                );
              })
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Education" />
          <div className={styles.section}>
            {profile.education.length === 0 ? (
              <p className={styles.small}>
                No education added yet. <a href="/profile/edit">Add it</a>
              </p>
            ) : (
              profile.education.map((entry) => (
                <article key={entry.id} className={styles.item}>
                  <h3 className={styles.itemTitle}>{entry.institution}</h3>
                  <p className={styles.itemMeta}>
                    {[
                      [entry.degree, entry.fieldOfStudy].filter(Boolean).join(', '),
                      period(
                        entry.startYear === null ? null : String(entry.startYear),
                        entry.endYear === null ? null : String(entry.endYear),
                        false,
                      ),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <Origin item={entry} />
                </article>
              ))
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Skills" />
          <div className={styles.section}>
            {profile.skills.length === 0 ? (
              <p className={styles.small}>
                No skills added yet. <a href="/profile/edit">Add some</a>
              </p>
            ) : (
              <ul className={styles.chips} role="list">
                {profile.skills.map((skill) => (
                  <li key={skill.id} className={styles.staticTag}>
                    {skill.name}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <div className={styles.stack}>
        <Card>
          <CardHeader title="Voice intro" />
          <div className={styles.section}>
            <VoiceIntro
              saved={
                voiceIntro
                  ? { id: voiceIntro.id, durationSeconds: voiceIntro.durationSeconds }
                  : null
              }
            />
          </div>
        </Card>

        <Card>
          <CardHeader title="Resume" />
          <div className={styles.section}>
            {profile.resumeFileId ? (
              <a
                className={styles.fileRow}
                href={`/api/profile/resume/${profile.resumeFileId}`}
                download
              >
                <span className={styles.fileIcon} aria-hidden="true">
                  CV
                </span>
                <span className={styles.fileText}>
                  <span className="b">Your resume</span>
                  <span className={styles.small}>Download the file this profile was read from</span>
                </span>
              </a>
            ) : (
              <p className={styles.small}>You typed this profile in. There is no resume on file.</p>
            )}
            <div>
              <ButtonLink href="/onboarding" variant="quiet" size="sm">
                <Icon name="upload" size="sm" />
                {profile.resumeFileId ? 'Replace resume' : 'Add a resume'}
              </ButtonLink>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="What you want"
            actions={
              <ButtonLink href="/preferences" variant="ghost" size="sm">
                {preferences.isSaved ? 'Edit' : 'Set'}
              </ButtonLink>
            }
          />
          <div className={styles.section}>
            {preferences.isSaved ? (
              <div>
                <div className={styles.kv}>
                  <span>Roles</span>
                  <span>{preferences.roleTitles.join(', ')}</span>
                </div>
                <div className={styles.kv}>
                  <span>Where</span>
                  <span>
                    {[...preferences.locations, preferences.isOpenToRemote ? 'Remote' : null]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </div>
                {preferences.noticePeriodDays !== null ? (
                  <div className={styles.kv}>
                    <span>Notice</span>
                    <span>
                      {preferences.noticePeriodDays === 0
                        ? 'Can join immediately'
                        : `${preferences.noticePeriodDays} days`}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className={styles.small}>
                Tell us the roles, places and pay you would consider, so we only show you roles
                worth your time.
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
