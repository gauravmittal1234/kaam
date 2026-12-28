'use client';

import Link from 'next/link';
import { useMemo, useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { ResumeTabs } from '@/components/ResumeTabs';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Icon,
  PageHeader,
  Stack,
  type IconName,
} from '@/components/ui';
import { buildResume } from '../build';
import { estimatePages } from '../estimate';
import { listImprovements } from '../improve';
import { TEMPLATE } from '../templates';
import { RESUME_SECTIONS, SECTION_LABEL, type ResumeSettings, type ResumeSource } from '../types';
import { ContactFields } from './ContactFields';
import { EditInProfile, JobChoices, SkillChoices } from './ContentChoices';
import { Accents } from './Accents';
import { MarksFields, MoreFields, ProjectFields } from './ExtraFields';
import { ResumeSheet } from './ResumeSheet';
import { TemplatePicker } from './TemplatePicker';
import styles from './resume.module.css';
import { contactProblems, useResumeSettings } from './use-settings';

const PARTS = ['contact', ...RESUME_SECTIONS, 'projects', 'extras'] as const;
type Part = (typeof PARTS)[number];
const PART_ICON: Record<Part, IconName> = {
  contact: 'user',
  summary: 'text',
  experience: 'briefcase',
  education: 'file',
  skills: 'check',
  projects: 'flag',
  extras: 'star',
};
/** Where an improvement on this screen is made. */
const PART_AT: Partial<Record<string, Part>> = { '#contact': 'contact', '#content': 'experience' };
const PART_LABEL: Record<Part, string> = {
  contact: 'Contact',
  ...SECTION_LABEL,
  projects: 'Projects',
  extras: 'Achievements and more',
};
/** A part of the profile, which can be left out. The others are typed here. */
type ProfilePart = (typeof RESUME_SECTIONS)[number];
const isFromProfile = (part: Part): part is ProfilePart =>
  RESUME_SECTIONS.some((each) => each === part);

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

/** The Resume screen: pick a template, see it, set it up, take it away. */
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
  const [part, setPart] = useState<Part | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const [isLarge, setIsLarge] = useState(false);
  const [isFetching, setIsFetching] = useState<string | null>(null);
  const document = useMemo(() => buildResume(source, settings), [source, settings]);
  const improvements = useMemo(
    () => listImprovements(source, settings, new Date(today)),
    [source, settings, today],
  );
  const problems = contactProblems(settings);
  const pages = estimatePages(document, settings.format);

  const lacksProof =
    settings.format === 'skills' && !document.sections.some((each) => each.kind === 'proof');
  const { extras } = settings;
  const changeExtras = (update: (now: typeof extras) => typeof extras) =>
    change((now) => ({ ...now, extras: update(now.extras) }));
  const has: Record<ProfilePart, boolean> = {
    summary: Boolean(source.summary?.trim()),
    experience: source.experience.length > 0,
    education: source.education.length > 0,
    skills: source.skills.length > 0,
  };

  /** Open a part's choices, and bring them into view where they are under the page. */
  function pick(id: Part) {
    flushSync(() => setPart(id));
    list.current?.querySelector(`[data-row="${id}"]`)?.scrollIntoView({ block: 'nearest' });
  }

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
      <ResumeTabs current="design" toImprove={improvements.length} />
      <Improve items={improvements} onPick={pick} />
      <div className={styles.studio}>
        <div className={styles.strip}>
          <Accents
            accent={settings.accent}
            onChange={(accent) => change((now) => ({ ...now, accent }))}
          />
          <TemplatePicker
            source={source}
            settings={settings}
            onChange={(format) => change((now) => ({ ...now, format }))}
          />
        </div>
        <div className={styles.desk}>
          <div className={styles.deskBar}>
            <div>
              <b>{TEMPLATE[settings.format].label}</b>
              <p>
                {lacksProof
                  ? 'Name two or more of your skills in the lines of your work, and they lead here.'
                  : TEMPLATE[settings.format].note}
              </p>
            </div>
            <span
              className={styles.fit}
              data-plain={TEMPLATE[settings.format].isPlain || undefined}
            >
              {TEMPLATE[settings.format].isPlain
                ? 'Safe for online forms'
                : 'Best sent to a person'}
            </span>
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
            className={styles.paper}
            role="region"
            aria-label="Preview of your resume"
            // It scrolls sideways when zoomed in, so the keyboard must reach it.
            tabIndex={isLarge ? 0 : undefined}
            data-testid="resume-preview"
            data-picked={part ?? undefined}
            // A shortcut for the pointer: every part can be opened in the list beside it too.
            onClick={(event) => {
              const picked = (event.target as Element).closest('[data-part]');
              const id = PARTS.find((each) => each === picked?.getAttribute('data-part'));
              if (id) pick(id);
            }}
          >
            <div className={isLarge ? styles.large : undefined}>
              <ResumeSheet document={document} look={settings} />
            </div>
          </div>
        </div>
        <div className={styles.panel}>
          <section className={styles.parts} aria-labelledby="parts-title">
            <h2 id="parts-title">On your resume</h2>
            <p>Press a part here or on the page. Your profile stays as it is.</p>
            <ul ref={list}>
              {PARTS.filter((each) => !isFromProfile(each) || has[each]).map((each) => {
                const isOpen = part === each;
                const isShown = !isFromProfile(each) || settings.sections[each];
                return (
                  <li key={each} data-row={each} data-open={isOpen || undefined}>
                    <div className={styles.partRow}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setPart(isOpen ? null : each)}
                      >
                        <Icon name={PART_ICON[each]} />
                        <span data-off={isShown ? undefined : ''}>{PART_LABEL[each]}</span>
                        <Icon name="down" size="sm" />
                      </button>
                      {!isFromProfile(each) ? null : (
                        <label className={styles.switch}>
                          <input
                            type="checkbox"
                            checked={isShown}
                            onChange={(event) => {
                              const isOn = event.target.checked;
                              change((now) => ({
                                ...now,
                                sections: { ...now.sections, [each]: isOn },
                              }));
                            }}
                          />
                          <span aria-hidden="true" />
                          <span className="visually-hidden">{PART_LABEL[each]}</span>
                        </label>
                      )}
                    </div>
                    {isOpen ? (
                      <div className={styles.partBody}>
                        {each === 'contact' ? (
                          <ContactFields
                            contact={settings.contact}
                            place={source.location}
                            problems={problems}
                            ownEmail={ownEmail}
                            onChange={(contact) => change((now) => ({ ...now, contact }))}
                          />
                        ) : !isShown ? (
                          <p className={styles.small}>Left out of your resume.</p>
                        ) : each === 'experience' ? (
                          <JobChoices source={source} settings={settings} change={change} />
                        ) : each === 'skills' ? (
                          <SkillChoices source={source} settings={settings} change={change} />
                        ) : each === 'projects' ? (
                          <ProjectFields extras={extras} onChange={changeExtras} />
                        ) : each === 'extras' ? (
                          <MoreFields extras={extras} onChange={changeExtras} />
                        ) : each === 'education' ? (
                          <>
                            <MarksFields extras={extras} onChange={changeExtras} source={source} />
                            <EditInProfile />
                          </>
                        ) : (
                          <EditInProfile />
                        )}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
          <WebCard web={web} />
        </div>
      </div>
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

/** The first thing to improve, and the rest behind it. */
function Improve({
  items,
  onPick,
}: {
  items: ReturnType<typeof listImprovements>;
  onPick: (part: Part) => void;
}) {
  const [first, ...rest] = items;
  if (!first) return null;
  const one = (item: (typeof items)[number]) => (
    <div className={styles.better}>
      <div>
        <b>{item.title}</b>
        <p>{item.detail}</p>
      </div>
      <Link
        href={item.href}
        className={styles.go}
        onClick={(event) => {
          const part = PART_AT[item.href];
          if (!part) return;
          event.preventDefault();
          onPick(part);
        }}
      >
        {item.action}
        <span className="visually-hidden">: {item.title}</span>
        <Icon name="next" size="sm" />
      </Link>
    </div>
  );
  return (
    <section
      id="improve"
      className={styles.improve}
      aria-label="What to improve"
      data-testid="resume-improve"
    >
      <Icon name="idea" />
      <div>
        {one(first)}
        {rest.length > 0 ? (
          <details>
            <summary>{rest.length} more to improve</summary>
            {rest.map((item) => (
              <div key={item.id}>{one(item)}</div>
            ))}
          </details>
        ) : null}
      </div>
    </section>
  );
}
