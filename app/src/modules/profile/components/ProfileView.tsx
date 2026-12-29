import Link from 'next/link';
import {
  Avatar,
  Badge,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  CompanyMark,
  Frame,
  Icon,
} from '@/components/ui';
import { ENGAGEMENT_LABEL, type Engagement } from '@/lib/engagement';
import type {
  ConfirmedProfile,
  Preferences,
  ProfileInput,
  Provenance,
  VoiceIntroSummary,
} from '../types';
import { Quotes } from './FormParts';
import { EditPart, ProfileEditor } from './ProfileEditor';
import { findProof } from './proof';
import { lengthOf, period, when, type Sources } from './review';
import { VoiceIntro } from './VoiceIntro';
import styles from './profile.module.css';

/**
 * Where an entry and its lines came from. Said only when some of the profile was read from a
 * resume: in one typed by hand, all of it is the person's own.
 */
function Origins({ items, isMixed }: { items: Provenance[]; isMixed: boolean }) {
  if (!isMixed) return null;
  const read = items.filter((item) => item.origin !== 'candidate');
  const own = items.length - read.length;
  if (read.length === 0) return <p className={styles.origin}>Added by you</p>;
  const quotes = read.flatMap((item) => (item.sourceQuote ? [item.sourceQuote] : []));
  return (
    <div className={styles.origin}>
      {quotes.length > 0 ? <Quotes quotes={quotes} /> : <p>From your resume</p>}
      {own > 0 ? <p>{own === 1 ? 'One line' : `${own} lines`} added by you</p> : null}
    </div>
  );
}

export interface ProfileViewProps {
  profile: ConfirmedProfile;
  preferences: Preferences;
  voiceIntro: VoiceIntroSummary | null;
  /** A newer resume has been read and is waiting to be checked. */
  hasPendingResume: boolean;
  /** The same profile as fields, for editing it here. */
  form: { input: ProfileInput; sources: Sources };
  now: Date;
}

/** The candidate's own confirmed profile. Never rendered for anyone else in this phase. */
export function ProfileView({
  profile,
  preferences,
  voiceIntro,
  hasPendingResume,
  form,
  now,
}: ProfileViewProps) {
  const isMixed = [
    ...profile.experience.flatMap((entry) => [entry, ...entry.highlights]),
    ...profile.education,
    ...profile.skills,
  ].some((item) => item.origin !== 'candidate');
  const proof = findProof(profile.experience);
  return (
    <ProfileEditor initial={form.input} sources={form.sources}>
      <Frame
        kind="rail"
        right={
          <>
            <Wanted preferences={preferences} />
            <Card>
              <CardHeader title="Voice introduction" />
              <CardBody>
                <VoiceIntro
                  saved={
                    voiceIntro
                      ? { id: voiceIntro.id, durationSeconds: voiceIntro.durationSeconds }
                      : null
                  }
                />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Resume" />
              <CardBody className={styles.resume}>
                <Link className={styles.file} href="/resume">
                  <Icon name="text" />
                  <span>
                    <b>Your resume on Rolish</b>
                    <span className={styles.quiet}>Made from this profile</span>
                  </span>
                  <Icon name="next" size="sm" />
                </Link>
                {profile.resumeFileId ? (
                  <a
                    className={styles.file}
                    href={`/api/profile/resume/${profile.resumeFileId}`}
                    download
                  >
                    <Icon name="file" />
                    <span>
                      <b>The resume you gave us</b>
                      <span className={styles.quiet}>This profile was read from it</span>
                    </span>
                    <Icon name="download" size="sm" />
                  </a>
                ) : (
                  <p className={styles.quiet}>
                    You have not uploaded a resume of your own. You do not need to.
                  </p>
                )}
                <ButtonLink href="/onboarding" size="sm">
                  <Icon name="upload" size="sm" />
                  {profile.resumeFileId ? 'Upload a newer one' : 'Upload a resume'}
                </ButtonLink>
              </CardBody>
            </Card>
          </>
        }
      >
        {hasPendingResume ? (
          <div className={styles.waiting}>
            <Icon name="file" />
            <p>
              <b>A new resume is waiting for you to check.</b> Your profile stays as it is until you
              confirm it.
            </p>
            <ButtonLink href="/onboarding" variant="primary" size="sm">
              Check it now
            </ButtonLink>
          </div>
        ) : null}

        <Card className={styles.head}>
          <div className={styles.cover} aria-hidden="true" />
          <div className={styles.face}>
            <Avatar name={profile.fullName} size="xl" />
          </div>
          <div className={styles.edit}>
            <EditPart part={{ kind: 'about' }} label="Edit about you">
              <Icon name="edit" size="sm" />
              Edit
            </EditPart>
          </div>
          <div className={styles.who}>
            <h2>{profile.fullName}</h2>
            {profile.headline ? <p className={styles.headline}>{profile.headline}</p> : null}
            {profile.location ? (
              <p className={styles.place}>
                <Icon name="pin" size="sm" />
                {profile.location}
              </p>
            ) : null}
            {profile.summary ? <p className={styles.summary}>{profile.summary}</p> : null}
          </div>
          {proof.length > 0 ? (
            <ul className={styles.proof} aria-label="In your own numbers">
              {proof.map((it) => (
                <li key={it.line}>
                  <b>{it.figure}</b>
                  <p>{it.line}</p>
                  <small>{it.company}</small>
                </li>
              ))}
            </ul>
          ) : null}
        </Card>

        <Card>
          <CardHeader
            title="Experience"
            actions={
              <EditPart part={{ kind: 'job', at: 'new' }} label="Add a job">
                <Icon name="plus" size="sm" />
                Add
              </EditPart>
            }
          />
          <CardBody>
            {profile.experience.length === 0 ? (
              <Nothing text="No jobs yet. Pitches draw on what you add here." />
            ) : (
              <ol className={styles.timeline}>
                {profile.experience.map((entry, index) => {
                  const dates = period(
                    when(entry.startYear, entry.startMonth),
                    when(entry.endYear, entry.endMonth),
                    entry.isCurrent,
                  );
                  return (
                    <li key={entry.id}>
                      <CompanyMark name={entry.company} size="lg" />
                      <article className={styles.item}>
                        <h3>
                          {entry.title}
                          {entry.isCurrent ? <Badge tone="green">Current</Badge> : null}
                        </h3>
                        <p className={styles.at}>{entry.company}</p>
                        <p className={styles.quiet}>
                          {[dates, lengthOf(entry, now), entry.location]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        {entry.highlights.length > 0 ? (
                          <ul className={styles.bullets}>
                            {entry.highlights.map((highlight) => (
                              <li key={highlight.id}>{highlight.text}</li>
                            ))}
                          </ul>
                        ) : null}
                        <Origins items={[entry, ...entry.highlights]} isMixed={isMixed} />
                      </article>
                      <EditPart part={{ kind: 'job', at: index }} label={`Edit job ${index + 1}`} />
                    </li>
                  );
                })}
              </ol>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Skills"
            actions={<EditPart part={{ kind: 'skills' }} label="Edit skills" />}
          />
          <CardBody>
            {profile.skills.length === 0 ? (
              <Nothing text="No skills yet. Jobs are matched on them." />
            ) : (
              <ul className={styles.chips} role="list">
                {profile.skills.map((skill) => (
                  <li key={skill.id}>{skill.name}</li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Education"
            actions={
              <EditPart part={{ kind: 'school', at: 'new' }} label="Add education">
                <Icon name="plus" size="sm" />
                Add
              </EditPart>
            }
          />
          <CardBody>
            {profile.education.length === 0 ? (
              <Nothing text="No education yet." />
            ) : (
              <ul className={styles.schools}>
                {profile.education.map((entry, index) => (
                  <li key={entry.id}>
                    <CompanyMark name={entry.institution} size="lg" />
                    <article className={styles.item}>
                      <h3>{entry.institution}</h3>
                      <p className={styles.at}>
                        {[entry.degree, entry.fieldOfStudy].filter(Boolean).join(', ')}
                      </p>
                      <p className={styles.quiet}>
                        {period(
                          entry.startYear === null ? null : String(entry.startYear),
                          entry.endYear === null ? null : String(entry.endYear),
                          false,
                        )}
                      </p>
                      <Origins items={[entry]} isMixed={isMixed} />
                    </article>
                    <EditPart
                      part={{ kind: 'school', at: index }}
                      label={`Edit education ${index + 1}`}
                    />
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </Frame>
    </ProfileEditor>
  );
}

function Nothing({ text }: { text: string }) {
  return <p className={styles.nothing}>{text}</p>;
}

/** What the person is looking for, in short. Their pay figures stay on Preferences. */
function Wanted({ preferences }: { preferences: Preferences }) {
  const facts: [string, string][] = [
    ['Roles', preferences.roleTitles.join(', ')],
    [
      'Where',
      [...preferences.locations, preferences.isOpenToRemote ? 'Remote' : null]
        .filter(Boolean)
        .join(', '),
    ],
    [
      'Kind of work',
      preferences.engagements.map((kind) => ENGAGEMENT_LABEL[kind as Engagement]).join(', '),
    ],
    [
      'Notice period',
      preferences.noticePeriodDays === null
        ? ''
        : preferences.noticePeriodDays === 0
          ? 'Can join immediately'
          : `${preferences.noticePeriodDays} days`,
    ],
  ];
  if (!preferences.isSaved) {
    return (
      <Card>
        <CardHeader title="What you want" />
        <CardBody className={styles.resume}>
          <p className={styles.quiet}>
            Tell us the roles, places and pay you would consider, so we only show you roles worth
            your time.
          </p>
          <ButtonLink href="/preferences" variant="primary">
            Set your preferences
          </ButtonLink>
        </CardBody>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader
        title="What you want"
        actions={
          <ButtonLink
            href="/preferences"
            variant="ghost"
            size="sm"
            className={styles.editWanted}
            aria-label="Edit preferences"
          >
            Edit
          </ButtonLink>
        }
      />
      <CardBody>
        <dl className={styles.facts}>
          {facts
            .filter(([, value]) => value)
            .map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>
      </CardBody>
    </Card>
  );
}
