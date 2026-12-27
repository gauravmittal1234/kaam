'use client';

import Link from 'next/link';
import { useMemo, useState, type MouseEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Frame,
  Icon,
  PageHeader,
  Stack,
} from '@/components/ui';
import { buildResume } from '../build';
import { estimatePages } from '../estimate';
import { listImprovements } from '../improve';
import {
  ACCENT_LABEL,
  FORMAT_LABEL,
  FORMAT_NOTE,
  RESUME_ACCENTS,
  RESUME_FORMATS,
  type ResumeSettings,
  type ResumeSource,
} from '../types';
import { ContactFields } from './ContactFields';
import { ContentChoices } from './ContentChoices';
import { ResumeSheet } from './ResumeSheet';
import styles from './resume.module.css';
import { contactProblems, useResumeSettings } from './use-settings';

export interface WebPageSummary {
  isLive: boolean;
  hasChanged: boolean;
  isBlocked: boolean;
  /** "rolish.in/r/asha-sample" */
  shown: string | null;
}

/** Hand a file to the browser's own downloads. The answer names it. */
function fetchFile(href: string) {
  const link = window.document.createElement('a');
  link.href = href;
  link.download = '';
  link.click();
}

/** The Resume screen: pick a format, see it, set it up, take it away. */
export function ResumeStudio({
  source,
  initial,
  web,
  today,
  ownEmail,
}: {
  source: ResumeSource;
  initial: ResumeSettings;
  web: WebPageSummary;
  /** Milliseconds, from the server, so both sides count the same months. */
  today: number;
  ownEmail: string;
}) {
  const { settings, change, flush, status, error } = useResumeSettings(initial);
  const [isLarge, setIsLarge] = useState(false);
  const [isFetching, setIsFetching] = useState<string | null>(null);
  const documents = useMemo(
    () =>
      Object.fromEntries(
        RESUME_FORMATS.map((format) => [format, buildResume(source, settings, format)]),
      ) as Record<ResumeSettings['format'], ReturnType<typeof buildResume>>,
    [source, settings],
  );
  const improvements = useMemo(
    () => listImprovements(source, settings, new Date(today)),
    [source, settings, today],
  );
  const problems = contactProblems(settings);
  const document = documents[settings.format];
  const pages = estimatePages(document, settings.format);

  /** A file is made from what is saved, so what is on screen is saved first. */
  async function download(event: MouseEvent<HTMLButtonElement>, kind: string) {
    event.currentTarget.blur();
    setIsFetching(kind);
    if (await flush()) fetchFile(`/api/resume/${kind}`);
    setIsFetching(null);
  }

  const saved =
    status === 'failed'
      ? (error ?? 'Not saved.')
      : status === 'waiting'
        ? 'Not saved: check your contact details.'
        : status === 'saving'
          ? 'Saving'
          : 'Saved';

  return (
    <Stack>
      <PageHeader
        title="Resume"
        subtitle={
          <>
            Made from <Link href="/profile">your profile</Link>.{' '}
            <span
              role="status"
              data-testid="resume-status"
              className={status === 'failed' || status === 'waiting' ? styles.bad : undefined}
            >
              {saved}
            </span>
          </>
        }
        actions={
          <div id="download" className={styles.downloads}>
            <Button
              variant="primary"
              busy={isFetching === 'pdf'}
              onClick={(event) => download(event, 'pdf')}
            >
              <Icon name="download" size="sm" />
              Download PDF
            </Button>
            <Button busy={isFetching === 'docx'} onClick={(event) => download(event, 'docx')}>
              Word
            </Button>
            <Button busy={isFetching === 'txt'} onClick={(event) => download(event, 'txt')}>
              Plain text
            </Button>
          </div>
        }
      />
      {improvements[0] ? (
        <a href="#improve" className={styles.toImprove}>
          <Icon name="idea" size="sm" />
          <span>
            {improvements.length === 1 ? 'One thing' : `${improvements.length} things`} to improve:{' '}
            {improvements[0].title}
          </span>
          <Icon name="next" size="sm" />
        </a>
      ) : null}
      <Frame
        kind="work"
        right={
          <>
            <WebCard web={web} />
            <ImproveCard items={improvements} />
            <ContactFields
              contact={settings.contact}
              place={source.location}
              problems={problems}
              ownEmail={ownEmail}
              onChange={(contact) => change((now) => ({ ...now, contact }))}
            />
            <ContentChoices source={source} settings={settings} change={change} />
          </>
        }
      >
        <Card>
          <CardBody className={styles.look}>
            <fieldset className={styles.formats}>
              <legend className="visually-hidden">Format</legend>
              {RESUME_FORMATS.map((format) => (
                <label key={format} className={styles.format}>
                  <input
                    type="radio"
                    name="format"
                    value={format}
                    className="visually-hidden"
                    checked={settings.format === format}
                    onChange={() => change((now) => ({ ...now, format }))}
                  />
                  <span className={styles.thumb} aria-hidden="true">
                    <ResumeSheet
                      document={documents[format]}
                      look={{ format, accent: settings.accent }}
                    />
                  </span>
                  <span>{FORMAT_LABEL[format]}</span>
                </label>
              ))}
            </fieldset>
            <div className={styles.lookRow}>
              <p>{FORMAT_NOTE[settings.format]}</p>
              <fieldset className={styles.accents}>
                <legend className="visually-hidden">Colour</legend>
                {RESUME_ACCENTS.map((accent) => (
                  <label key={accent} title={ACCENT_LABEL[accent]}>
                    <input
                      type="radio"
                      name="accent"
                      value={accent}
                      className="visually-hidden"
                      checked={settings.accent === accent}
                      onChange={() => change((now) => ({ ...now, accent }))}
                    />
                    <span className={styles[accent]} aria-hidden="true" />
                    <span className="visually-hidden">{ACCENT_LABEL[accent]}</span>
                  </label>
                ))}
              </fieldset>
            </div>
          </CardBody>
          <div className={styles.desk}>
            <div className={styles.deskBar}>
              <span data-testid="resume-pages">
                About {pages} {pages === 1 ? 'page' : 'pages'}
              </span>
              <button
                type="button"
                className={styles.zoom}
                aria-pressed={isLarge}
                onClick={() => setIsLarge(!isLarge)}
              >
                <Icon name="search" size="sm" />
                {isLarge ? 'Fit to screen' : 'Zoom in'}
              </button>
            </div>
            <div
              className={styles.scroll}
              role="region"
              aria-label="Preview of your resume"
              // It scrolls sideways when zoomed in, so the keyboard must reach it.
              tabIndex={isLarge ? 0 : undefined}
              data-testid="resume-preview"
            >
              <div className={isLarge ? styles.large : undefined}>
                <ResumeSheet document={document} look={settings} />
              </div>
            </div>
          </div>
        </Card>
      </Frame>
    </Stack>
  );
}

function WebCard({ web }: { web: WebPageSummary }) {
  const badge = web.isBlocked ? (
    <Badge tone="red">Taken down</Badge>
  ) : web.isLive ? (
    <Badge tone={web.hasChanged ? 'amber' : 'green'}>
      {web.hasChanged ? 'Out of date' : 'Live'}
    </Badge>
  ) : null;
  return (
    <Card>
      <CardHeader title="Web resume" actions={badge} />
      <CardBody className={styles.web}>
        <p>
          {web.isBlocked
            ? 'Rolish took this page down.'
            : web.isLive
              ? web.hasChanged
                ? 'Your profile has changed since you published.'
                : web.shown
              : 'One link to send instead of a file. You choose what it shows.'}
        </p>
        <Link href="/resume/web" className={styles.go}>
          {web.isBlocked
            ? 'See why'
            : web.isLive
              ? web.hasChanged
                ? 'Update the page'
                : 'Manage'
              : 'Set it up'}
          <Icon name="next" size="sm" />
        </Link>
      </CardBody>
    </Card>
  );
}

function ImproveCard({ items }: { items: ReturnType<typeof listImprovements> }) {
  if (items.length === 0) return null;
  return (
    <Card id="improve">
      <CardHeader title="What to improve" />
      <ul className={styles.improve} data-testid="resume-improve">
        {items.map((item) => (
          <li key={item.id}>
            <b>{item.title}</b>
            <p>{item.detail}</p>
            <Link href={item.href} className={styles.go}>
              {item.action}
              <span className="visually-hidden">: {item.title}</span>
              <Icon name="next" size="sm" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
