'use client';

import Link from 'next/link';
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { ResumeHeader } from '@/components/ResumeHeader';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Icon,
  Stack,
  type IconName,
  Tucked,
  Unfold,
  ActionBar,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { factsOf, pagesOf, thisMonth } from '../layout';
import { recommend } from '../recommend';
import { reviewResume } from '../review/engine';
import type { AimJob } from '../review/types';
import { TEMPLATE, type Need } from '../templates';
import {
  RESUME_FORMATS,
  RESUME_SECTIONS,
  SECTION_LABEL,
  type ResumeFormat,
  type ResumeSettings,
  type ResumeSource,
} from '../types';
import { ContactFields } from './ContactFields';
import { EditInProfile, JobChoices, SkillChoices } from './ContentChoices';
import { Accents } from './Accents';
import { MarksFields, MoreFields, ProjectFields } from './ExtraFields';
import { Sheet } from './Sheet';
import {
  AimField,
  isFilled,
  isSpecial,
  needLabel,
  PhotoField,
  SpecialFields,
} from './SpecialFields';
import { FormSafe, Thumb, TypeGallery, useLayoutOf, type Drawn } from './TypeGallery';
import { ReviewEntry } from './review/ReviewEntry';
import styles from './resume.module.css';
import types from './types.module.css';
import { contactProblems, useResumeSettings } from './use-settings';

const PARTS = ['contact', ...RESUME_SECTIONS, 'projects', 'extras'] as const;
type Part = (typeof PARTS)[number];
/** What a type asks for that is one of the parts every resume has. */
const PART_OF: Partial<Record<Need, Part>> = {
  projects: 'projects',
  marks: 'education',
  languages: 'extras',
};
const EVERY_NEED = [...new Set(Object.values(TEMPLATE).flatMap((one) => one.needs))];
const PART_ICON: Record<Part, IconName> = {
  contact: 'user',
  summary: 'text',
  experience: 'briefcase',
  education: 'file',
  skills: 'check',
  projects: 'flag',
  extras: 'star',
};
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
  aim,
  hasPhoto,
}: {
  source: ResumeSource;
  initial: ResumeSettings;
  web: WebPageSummary;
  /** Milliseconds, from the server, so both sides count the same months. */
  today: number;
  ownEmail: string;
  /** The job the resume is aimed at, so that the review counts the same here as on its own page. */
  aim: AimJob | null;
  hasPhoto: boolean;
}) {
  const { settings, change, flush, status, error } = useResumeSettings(initial);
  const [part, setPart] = useState<Part | Need | null>(null);
  const [isBrowsing, setIsBrowsing] = useState(false);
  const [photo, setPhoto] = useState(hasPhoto ? '/api/resume/photo' : null);
  const list = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const [isLarge, setIsLarge] = useState(false);
  const [isFetching, setIsFetching] = useState<string | null>(null);
  const now = useMemo(() => thisMonth(new Date(today)), [today]);
  const drawn = useMemo<Drawn>(
    () => ({ source, settings, aim, now, photo }),
    [source, settings, aim, now, photo],
  );
  const layout = useLayoutOf(drawn, settings.format);
  // The page itself follows every key. These may come a moment later.
  const later = useDeferredValue(drawn);
  const advice = useMemo(
    () =>
      recommend(factsOf(source, later.settings, { aim, now }))
        .filter((one) => one.format !== settings.format)
        .slice(0, 2),
    [source, later, aim, now, settings.format],
  );
  const toImprove = useMemo(
    () => reviewResume({ source, settings, job: aim, today: new Date(today) }).open,
    [source, settings, aim, today],
  );
  const problems = contactProblems(settings);
  const pages = pagesOf(layout);
  const template = TEMPLATE[settings.format];

  const { extras } = settings;
  const changeExtras = (update: (now: typeof extras) => typeof extras) =>
    change((now) => ({ ...now, extras: update(now.extras) }));
  const has: Record<ProfilePart, boolean> = {
    summary: Boolean(source.summary?.trim()),
    experience: source.experience.length > 0,
    education: source.education.length > 0,
    skills: source.skills.length > 0,
  };
  // What this type asks for, and whatever was typed for another and still stands on the page.
  const needs = EVERY_NEED.filter(
    (need) =>
      template.needs.includes(need) ||
      (isSpecial(need) && isFilled(need, settings, { aim, photo })),
  ).sort((a, b) => place(template.needs, a) - place(template.needs, b));
  const missing = template.needs.filter((need) => !isFilled(need, settings, { aim, photo }));

  const inView = (id: string, block: ScrollLogicalPosition) =>
    list.current?.querySelector(`[data-row="${id}"]`)?.scrollIntoView({ block });
  /** Open a part's choices, and bring them into view where they are under the page. */
  function pick(id: Part) {
    flushSync(() => setPart(id));
    inView(id, 'nearest');
  }
  function use(format: ResumeFormat) {
    change((now) => ({ ...now, format }));
    flushSync(() => {
      setIsBrowsing(false);
      setPart(null);
    });
    window.scrollTo({ top: 0 });
    card.current?.focus({ preventScroll: true });
  }

  // Other screens link to a part by its name: /resume#projects opens the projects, #types the types.
  useEffect(() => {
    const open = () => {
      const id = window.location.hash.slice(1);
      if (id === 'types') setIsBrowsing(true);
      if (!Object.hasOwn(PART_LABEL, id)) return;
      setIsBrowsing(false);
      setPart(id as Part);
      requestAnimationFrame(() => inView(id, 'center'));
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);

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
      <ResumeHeader
        current="design"
        toImprove={toImprove.length}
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
          <div id="download" data-tucked>
            <Tucked label="Other kinds of file">
              <Button
                variant="primary"
                className={phone.wide}
                busy={isFetching === 'pdf'}
                onClick={(event) => download(event, 'pdf')}
              >
                <Icon name="download" size="sm" />
                Download PDF
              </Button>
              <Button
                data-done
                busy={isFetching === 'docx'}
                onClick={(event) => download(event, 'docx')}
              >
                Word
              </Button>
              <Button
                data-done
                busy={isFetching === 'txt'}
                onClick={(event) => download(event, 'txt')}
              >
                Plain text
              </Button>
            </Tucked>
          </div>
        }
      />
      {status === 'failed' || status === 'waiting' ? (
        <p className={`${styles.bad} ${phone.phone}`}>{saved}</p>
      ) : null}
      {toImprove.length > 0 && !isBrowsing ? <ReviewEntry open={toImprove} /> : null}
      {isBrowsing ? (
        <TypeGallery drawn={drawn} onUse={use} onClose={() => setIsBrowsing(false)} />
      ) : (
        <div className={styles.studio}>
          <section
            ref={card}
            tabIndex={-1}
            className={types.now}
            aria-label="Type of resume"
            data-testid="resume-type"
          >
            <div className={types.nowHead}>
              <h2>{template.label}</h2>
              <p className={phone.wide}>{template.note}</p>
              <p>
                <FormSafe format={settings.format} />{' '}
                <span data-testid="resume-pages" className={phone.wide}>
                  About {pages} {pages === 1 ? 'page' : 'pages'}
                </span>
              </p>
            </div>
            <Accents
              accent={settings.accent}
              onChange={(accent) => change((now) => ({ ...now, accent }))}
            />
            {advice.length > 0 ? (
              <div className={types.try}>
                <h3>Also suits you</h3>
                <ul>
                  {advice.map(({ format, reason }) => (
                    <li key={format}>
                      <button
                        type="button"
                        className={types.card}
                        aria-label={`Use ${TEMPLATE[format].label}`}
                        aria-describedby={`try-${format}`}
                        onClick={() => change((now) => ({ ...now, format }))}
                      >
                        <Thumb {...later} format={format} />
                        <b>{TEMPLATE[format].label}</b>
                        <span id={`try-${format}`} className={phone.wide}>
                          {reason}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <Button block onClick={() => setIsBrowsing(true)}>
              See all {RESUME_FORMATS.length} types
            </Button>
          </section>
          <div className={styles.desk}>
            <div className={styles.deskBar}>
              <span className={phone.wide}>Press any part of the page to change it.</span>
              <button
                type="button"
                className={styles.zoom}
                aria-pressed={isLarge}
                onClick={() => setIsLarge(!isLarge)}
              >
                <Icon name="search" size="sm" />
                <span>{isLarge ? 'Fit to screen' : 'Zoom in'}</span>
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
              <div key={settings.format} className={isLarge ? styles.large : styles.turned}>
                <Sheet layout={layout} accent={settings.accent} photo={photo} />
              </div>
            </div>
          </div>
          <div ref={list} className={styles.panel}>
            {needs.length > 0 ? (
              <section className={styles.parts} aria-labelledby="needs-title">
                <h2 id="needs-title">This type asks for</h2>
                <p className={phone.wide}>
                  {missing.length > 0
                    ? 'Not on your profile. What you leave empty stays off the page.'
                    : 'All here. Change it whenever you like.'}
                </p>
                <ul>
                  {needs.map((need) => {
                    const isDone = isFilled(need, settings, { aim, photo });
                    const other = PART_OF[need];
                    return (
                      <Row
                        key={need}
                        id={other ? `need-${need}` : need}
                        icon={isDone ? 'check' : 'plus'}
                        label={needLabel(need)}
                        note={isDone ? 'Added' : 'Add'}
                        isDone={isDone}
                        isOpen={part === need && !other}
                        onToggle={() =>
                          other ? pick(other) : setPart(part === need ? null : need)
                        }
                      >
                        {need === 'aim' ? (
                          <AimField aim={aim} />
                        ) : need === 'photo' ? (
                          <PhotoField photo={photo} onChange={setPhoto} />
                        ) : isSpecial(need) ? (
                          <SpecialFields
                            need={need}
                            special={settings.special}
                            onChange={(update) =>
                              change((now) => ({ ...now, special: update(now.special) }))
                            }
                          />
                        ) : null}
                      </Row>
                    );
                  })}
                </ul>
              </section>
            ) : null}
            <section className={styles.parts} aria-labelledby="parts-title">
              <h2 id="parts-title">On your resume</h2>
              <p className={phone.wide}>Leave a part out here and your profile stays as it is.</p>
              <ul>
                {PARTS.filter((each) => !isFromProfile(each) || has[each]).map((each) => {
                  const isShown = !isFromProfile(each) || settings.sections[each];
                  return (
                    <Row
                      key={each}
                      id={each}
                      icon={PART_ICON[each]}
                      label={PART_LABEL[each]}
                      isOff={!isShown}
                      isOpen={part === each}
                      onToggle={() => setPart(part === each ? null : each)}
                      side={
                        !isFromProfile(each) ? null : (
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
                        )
                      }
                    >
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
                    </Row>
                  );
                })}
              </ul>
            </section>
            <WebCard web={web} />
          </div>
        </div>
      )}
      {isBrowsing ? null : (
        <div className={phone.foot}>
          <ActionBar isPhoneOnly>
            <Button
              variant="primary"
              busy={isFetching === 'pdf'}
              onClick={(event) => download(event, 'pdf')}
            >
              <Icon name="download" size="sm" />
              Download PDF
            </Button>
          </ActionBar>
        </div>
      )}
    </Stack>
  );
}
const place = (needs: Need[], need: Need) => {
  const at = needs.indexOf(need);
  return at === -1 ? needs.length : at;
};

/** One part of the resume, with what can be changed about it under it. */
function Row({
  id,
  icon,
  label,
  note,
  isDone,
  isOff,
  isOpen,
  onToggle,
  side,
  children,
}: {
  id: string;
  icon: IconName;
  label: string;
  note?: string;
  isDone?: boolean;
  isOff?: boolean;
  isOpen: boolean;
  onToggle: () => void;
  side?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li data-row={id} data-open={isOpen || undefined}>
      <div className={styles.partRow} data-done={isDone}>
        <button type="button" aria-label={label} aria-expanded={isOpen} onClick={onToggle}>
          <Icon name={icon} />
          <span data-off={isOff ? '' : undefined}>{label}</span>
          {note ? <small>{note}</small> : null}
          <Icon name="down" size="sm" />
        </button>
        {side}
      </div>
      {isOpen ? (
        <Unfold title={label} onClose={onToggle} className={styles.partBody}>
          {children}
        </Unfold>
      ) : null}
    </li>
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
                ? 'Your resume has changed since you published.'
                : web.shown
              : 'One link instead of a file.'}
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
