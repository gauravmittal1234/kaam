'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { markSelfSentAction } from '@/app/actions/outreach';
import { saveDoorAction, shortenDoorsAction } from '@/app/actions/doors';
import { Problem, reach, useRun } from '@/components/forms';
import { Button, Field, Icon, initialsFor, type IconName } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import { PitchDownloads } from '@/modules/pitch/components/PitchDownloads';
import {
  DOOR_ABOUT,
  DOOR_LABEL,
  DOORS,
  FORM_EMPTY,
  FORM_LABEL,
  FORM_LIMIT,
  FORM_QUESTIONS,
  LENGTH,
  PAY_LINES,
  type Door,
  type DoorsView,
  type StoredDoor,
  type TextDoor,
} from '../types';
import styles from './doors.module.css';

const ICON: Record<Door, IconName> = {
  note: 'plus',
  message: 'chat',
  whatsapp: 'send',
  letter: 'file',
  form: 'text',
};
const SENT_VIA: Record<Door, string> = {
  note: 'linkedin',
  message: 'linkedin',
  whatsapp: 'whatsapp',
  letter: 'other',
  form: 'company_page',
};
/** What is sent by the person, in their own words for it. */
const SENT_LABEL: Record<Door, string> = {
  note: 'I sent the request',
  message: 'I sent the message',
  whatsapp: 'I sent it on WhatsApp',
  letter: 'I sent the letter',
  form: 'I sent the form',
};
const TIP: Record<TextDoor, string> = {
  note: 'LinkedIn cuts a note at 300 characters. One fact and one question is enough.',
  message: 'Read on a phone, between two meetings. Under 700 characters gets read to the end.',
  whatsapp: 'Only write to a number that was given to you. Say who you are first.',
  letter: 'One page. It opens with the job, then your proof, then a request to talk.',
};
const SAVE_AFTER_MS = 700;
const SHORT = ['note', 'message', 'whatsapp'] as const;
const isShort = (door: Door) => (SHORT as readonly string[]).includes(door);
const digitsOf = (number: string) => number.replace(/\D/g, '').replace(/^0+/, '');

type Texts = Record<StoredDoor, string>;
const textsOf = (view: DoorsView): Texts =>
  Object.fromEntries(
    Object.entries(view.texts).map(([door, { made, own }]) => [door, own ?? made]),
  ) as Texts;

/** The pitch in the shape of each place, to change where it will be read, copy and send. */
export function Doors({ view, today, start }: { view: DoorsView; today: string; start: Door }) {
  const [door, setDoor] = useState<Door>(start);
  const [texts, setTexts] = useState(() => textsOf(view));
  const [saving, setSaving] = useState<'saving' | 'saved' | string | null>(null);
  const [isSent, setSent] = useState(view.isSent);
  const shorten = useRun();
  const mark = useRun();
  const timers = useRef(new Map<StoredDoor, ReturnType<typeof setTimeout>>());
  const latest = useRef(texts);
  const tabs = useRef<HTMLDivElement>(null);

  const save = async (which: StoredDoor) => {
    clearTimeout(timers.current.get(which));
    timers.current.delete(which);
    const body = latest.current[which];
    const { made } = view.texts[which];
    // Left empty is back to what was made, once they go on. A form answer that had none stays so.
    const result = await reach(() =>
      saveDoorAction(view.pitchId, which, body.trim() ? body : null),
    );
    if (result.ok && !body.trim() && made) {
      latest.current = { ...latest.current, [which]: made };
      setTexts(latest.current);
    }
    setSaving(result.ok ? 'saved' : result.error);
  };
  const flush = () => Promise.all([...timers.current.keys()].map(save));
  const change = (which: StoredDoor, body: string) => {
    latest.current = { ...latest.current, [which]: body };
    setTexts(latest.current);
    setSaving('saving');
    clearTimeout(timers.current.get(which));
    if (body.trim()) {
      timers.current.set(
        which,
        setTimeout(() => void save(which), SAVE_AFTER_MS),
      );
    } else
      timers.current.set(
        which,
        setTimeout(() => {}, 0),
      );
  };
  const reset = (which: StoredDoor) => {
    latest.current = { ...latest.current, [which]: view.texts[which].made };
    setTexts(latest.current);
    void save(which);
  };
  const seen = useRef(view);
  useEffect(() => {
    // Shorter texts came back from the server: they take the place of what is on the screen.
    if (seen.current === view) return;
    seen.current = view;
    if (timers.current.size > 0) return;
    latest.current = textsOf(view);
    setTexts(latest.current);
  }, [view]);

  const onKey = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = DOORS[(DOORS.indexOf(door) + step + DOORS.length) % DOORS.length] as Door;
    setDoor(next);
    tabs.current?.querySelector<HTMLElement>(`[data-door="${next}"]`)?.focus();
  };
  useEffect(() => {
    // On a phone the chosen one can start out of sight.
    const row = tabs.current;
    const chosen = row?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (row && chosen)
      row.scrollLeft = chosen.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2;
  }, [door]);
  const isChanged = (which: StoredDoor) => texts[which] !== view.texts[which].made;
  const answered = FORM_QUESTIONS.filter((each) => texts[`form:${each}`].trim()).length;

  return (
    <div className={styles.doors} data-testid="doors">
      <div
        ref={tabs}
        className={styles.rail}
        role="tablist"
        aria-label="Where it goes"
        aria-orientation="vertical"
        onKeyDown={onKey}
      >
        {DOORS.map((each) => (
          <button
            key={each}
            type="button"
            role="tab"
            id={`door-${each}`}
            data-door={each}
            aria-selected={each === door}
            aria-controls="door-panel"
            tabIndex={each === door ? 0 : -1}
            onClick={() => setDoor(each)}
          >
            <span className={styles.mark}>
              <Icon name={ICON[each]} />
            </span>
            <span className={styles.which}>
              <b>{DOOR_LABEL[each]}</b>
              <small>{DOOR_ABOUT[each]}</small>
            </span>
            <span className={styles.size}>
              {each === 'form'
                ? `${answered} of ${FORM_QUESTIONS.length}`
                : texts[each].length.toLocaleString('en-IN')}
              <span className="visually-hidden">{each === 'form' ? ' ready' : ' characters'}</span>
            </span>
          </button>
        ))}
      </div>

      <div
        id="door-panel"
        className={styles.panel}
        role="tabpanel"
        aria-labelledby={`door-${door}`}
        data-door={door}
      >
        <div className={styles.ground} key={door}>
          {door === 'form' ? (
            <FormSheet
              view={view}
              texts={texts}
              onChange={change}
              onLeave={(which) => void (timers.current.has(which) && save(which))}
              onReset={reset}
              isChanged={isChanged}
            />
          ) : (
            <Preview door={door} view={view}>
              <Writing
                label={`Your ${DOOR_LABEL[door]}`}
                value={texts[door]}
                limit={LENGTH[door].limit}
                onChange={(body) => change(door, body)}
                onLeave={() => void (timers.current.has(door) && save(door))}
              />
            </Preview>
          )}
        </div>

        <aside className={styles.side}>
          {door === 'form' ? (
            <p className={styles.tip}>
              Copy each answer into their form. Change one here first if they ask it another way.
            </p>
          ) : (
            <>
              <Count length={texts[door].length} {...LENGTH[door]} />
              <p className={styles.tip}>{TIP[door]}</p>
            </>
          )}
          <div className={styles.acts}>
            {door === 'whatsapp' ? (
              <WhatsApp pitchId={view.isSent ? view.pitchId : null} text={texts.whatsapp} />
            ) : door === 'note' || door === 'message' ? (
              <CopyButton
                key={door}
                text={texts[door]}
                label="Copy and open LinkedIn"
                variant="primary"
                onCopied={() => {
                  if (view.isSent) opened(view.pitchId, 'linkedin');
                  window.open('https://www.linkedin.com/', '_blank', 'noopener,noreferrer');
                }}
              />
            ) : door === 'letter' ? (
              <LetterFiles pitchId={view.pitchId} flush={flush} />
            ) : null}
            {door === 'form' ? null : (
              <CopyButton key={`${door}-copy`} text={texts[door]} label="Copy" variant="outline" />
            )}
          </div>
          {isShort(door) ? (
            <div className={styles.shorter}>
              <Button
                variant="quiet"
                size="sm"
                busy={shorten.pending}
                disabled={view.shortensLeft === 0}
                onClick={() =>
                  shorten.run(async () => {
                    await flush();
                    const result = await shortenDoorsAction(view.pitchId);
                    if (!result.ok) return result;
                    return result.changed.length > 0
                      ? result
                      : {
                          ok: false as const,
                          error:
                            'Nothing shorter held up against your checked words, so these stay.',
                        };
                  })
                }
              >
                <Icon name="edit" size="sm" />
                Say all three shorter
              </Button>
              <small>
                {view.shortensLeft === 0
                  ? 'You used all of today’s tries.'
                  : 'Rewrites the note and both messages from your checked words. Your changes to them are replaced.'}
              </small>
              <Problem error={shorten.error} />
            </div>
          ) : null}
          {door === 'form' || door === 'letter' ? (
            <div className={styles.files}>
              <h2>Goes with it</h2>
              <PitchDownloads pitchId={view.pitchId} />
            </div>
          ) : null}
          <p className={styles.state} role="status">
            {saving === 'saving'
              ? 'Saving…'
              : saving === 'saved'
                ? 'Saved'
                : (saving ?? 'Your changes are kept as you type.')}
            {door !== 'form' && isChanged(door) ? (
              <button type="button" onClick={() => reset(door)}>
                Undo my changes
              </button>
            ) : null}
          </p>
          <div className={styles.sent} data-sent={isSent || undefined}>
            {isSent ? (
              <p data-testid="door-sent">
                <Icon name="check" size="sm" />
                This pitch is marked as sent. Your tracker has it.
              </p>
            ) : (
              <>
                <p>
                  Rolish sends nothing from here. Tell us when you did, and your tracker follows it.
                </p>
                <Button
                  variant="outline"
                  busy={mark.pending}
                  onClick={() =>
                    mark.run(
                      () => markSelfSentAction(view.pitchId, { via: SENT_VIA[door], on: today }),
                      () => setSent(true),
                    )
                  }
                >
                  <Icon name="check" size="sm" />
                  {SENT_LABEL[door]}
                </Button>
                <Problem error={mark.error} />
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

const opened = (pitchId: number, channel: 'linkedin' | 'whatsapp') =>
  void fetch(`/api/pitches/${pitchId}/opened/${channel}`, {
    method: 'POST',
    keepalive: true,
  }).catch(() => undefined);

/** A text that grows with what is in it, so that it always looks like what will be read. */
function Writing({
  label,
  value,
  limit,
  onChange,
  onLeave,
  placeholder,
  rows = 2,
}: {
  label: string;
  value: string;
  rows?: number;
  limit: number;
  onChange: (value: string) => void;
  onLeave: () => void;
  placeholder?: string;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const area = box.current;
    if (!area) return;
    const fit = () => {
      area.style.height = 'auto';
      area.style.height = `${area.scrollHeight}px`;
    };
    fit();
    // A narrower screen breaks the lines elsewhere.
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [value]);
  return (
    <textarea
      ref={box}
      className={styles.writing}
      aria-label={label}
      rows={rows}
      maxLength={limit}
      value={value}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      onBlur={onLeave}
    />
  );
}

/** Where it lands, drawn plainly: nobody else's colours, marks or words. */
function Preview({
  door,
  view,
  children,
}: {
  door: TextDoor;
  view: DoorsView;
  children: ReactNode;
}) {
  const to = view.toFirstName ?? 'The hiring manager';
  const face = (
    <span className={styles.face} aria-hidden="true">
      {view.toFirstName ? initialsFor(view.toFirstName) : <Icon name="user" />}
    </span>
  );
  if (door === 'letter') {
    return (
      <article
        className={styles.paper}
        data-accent={view.look.accent}
        data-serif={view.look.isSerif || undefined}
      >
        <h2>{view.candidateName}</h2>
        {view.contact.length > 0 ? <p>{view.contact.join('  |  ')}</p> : null}
        <hr />
        {children}
      </article>
    );
  }
  if (door === 'note') {
    return (
      <section className={styles.invite}>
        <header>
          {face}
          <span>
            <b>{to}</b>
            <small>{shownName(view.companyName)}</small>
          </span>
        </header>
        <h2>Your note with the request</h2>
        {children}
        <footer aria-hidden="true">
          <span>Cancel</span>
          <span>Send</span>
        </footer>
      </section>
    );
  }
  const isPhone = door === 'whatsapp';
  return (
    <section className={isPhone ? styles.phone : styles.thread}>
      <header>
        {face}
        <span>
          <b>{to}</b>
          <small>{shownName(view.companyName)}</small>
        </span>
      </header>
      <div className={styles.talk}>
        <i>Today</i>
        <div className={styles.bubble}>
          {children}
          <small aria-hidden="true">Now</small>
        </div>
      </div>
      <footer aria-hidden="true">
        <span>Write a message</span>
        <Icon name="send" size="sm" />
      </footer>
    </section>
  );
}

/** How long it is, against what fits and what gets read. */
function Count({ length, limit, good }: { length: number; limit: number; good: number }) {
  const tone = length > limit ? 'over' : length > good ? 'long' : 'good';
  const line =
    tone === 'over'
      ? `${length - limit} too many`
      : tone === 'long'
        ? 'It fits, but few read this far'
        : good === limit
          ? `${limit - length} left`
          : 'A good length';
  const scale = Math.min(good * 1.5, limit);
  return (
    <div className={styles.count} data-tone={tone} data-testid="door-count">
      <p>
        <b>{length.toLocaleString('en-IN')}</b> of {good.toLocaleString('en-IN')} characters
      </p>
      <svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
        <rect width="100" height="6" rx="1" />
        <rect width={Math.min(100, (length / scale) * 100)} height="6" rx="1" />
        {good < scale ? <line x1={(good / scale) * 100} x2={(good / scale) * 100} y2="6" /> : null}
      </svg>
      <small>{line}</small>
    </div>
  );
}

function CopyButton({
  text,
  label,
  variant,
  size = 'md',
  about,
  onCopied,
}: {
  text: string;
  label: string;
  variant: 'primary' | 'outline' | 'quiet';
  size?: 'sm' | 'md';
  /** For a screen reader, where several stand on one page. */
  about?: string;
  onCopied?: () => void;
}) {
  const [state, setState] = useState<'copied' | 'refused' | null>(null);
  useEffect(() => {
    if (state !== 'copied') return;
    const timer = setTimeout(() => setState(null), 2500);
    return () => clearTimeout(timer);
  }, [state]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
      onCopied?.();
    } catch {
      // Missing where the page is not served securely, or not allowed by the browser.
      setState('refused');
    }
  };
  return (
    <Button variant={variant} size={size} disabled={!text.trim()} onClick={() => void copy()}>
      <Icon name={state === 'copied' ? 'check' : 'copy'} size="sm" />
      <span aria-live="polite">
        {state === 'copied'
          ? 'Copied'
          : state === 'refused'
            ? 'Select the text and copy it'
            : label}
      </span>
      {about ? <span className="visually-hidden"> {about}</span> : null}
    </Button>
  );
}

/** The number is used to open WhatsApp and goes nowhere else: not to Rolish, not into storage. */
function WhatsApp({ pitchId, text }: { pitchId: number | null; text: string }) {
  const [number, setNumber] = useState('');
  const digits = digitsOf(number);
  // Ten digits is a number in India written without its country.
  const full = digits.length === 10 ? `91${digits}` : digits;
  const isReady = full.length >= 11 && full.length <= 15 && text.trim() !== '';
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!isReady) return;
        if (pitchId !== null) opened(pitchId, 'whatsapp');
        window.open(
          `https://wa.me/${full}?text=${encodeURIComponent(text)}`,
          '_blank',
          'noopener,noreferrer',
        );
      }}
    >
      <Field
        name="number"
        label="Their number"
        type="tel"
        inputMode="tel"
        autoComplete="off"
        placeholder="98765 43210"
        hint="Stays in this browser. We never see it."
        value={number}
        onChange={(event) => setNumber(event.target.value)}
      />
      <Button type="submit" variant="primary" disabled={!isReady}>
        <Icon name="external" size="sm" />
        Open WhatsApp
      </Button>
    </form>
  );
}

function LetterFiles({ pitchId, flush }: { pitchId: number; flush: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  // The file is made from what is saved, so what was just typed is saved first.
  const get = async (kind: 'pdf' | 'docx') => {
    setBusy(true);
    await flush();
    setBusy(false);
    const link = document.createElement('a');
    link.href = `/api/pitches/${pitchId}/letter/${kind}`;
    link.download = '';
    link.click();
  };
  return (
    <>
      <Button variant="primary" busy={busy} onClick={() => void get('pdf')}>
        <Icon name="download" size="sm" />
        Download PDF
      </Button>
      <Button variant="outline" disabled={busy} onClick={() => void get('docx')}>
        <Icon name="download" size="sm" />
        Download Word
      </Button>
    </>
  );
}

function FormSheet({
  view,
  texts,
  onChange,
  onLeave,
  onReset,
  isChanged,
}: {
  view: DoorsView;
  texts: Texts;
  onChange: (which: StoredDoor, body: string) => void;
  onLeave: (which: StoredDoor) => void;
  onReset: (which: StoredDoor) => void;
  isChanged: (which: StoredDoor) => boolean;
}) {
  return (
    <section className={styles.sheet}>
      <header>
        <b>{shownName(view.companyName)}</b>
        <span>{view.roleTitle}</span>
      </header>
      <ol>
        {FORM_QUESTIONS.map((question) => {
          const which: StoredDoor = `form:${question}`;
          const text = texts[which];
          return (
            <li key={question} data-empty={text.trim() ? undefined : ''}>
              <h3>{FORM_LABEL[question]}</h3>
              <Writing
                label={FORM_LABEL[question]}
                value={text}
                limit={FORM_LIMIT}
                rows={question.startsWith('why') || question === 'project' ? 2 : 1}
                placeholder={FORM_EMPTY[question]}
                onChange={(body) => onChange(which, body)}
                onLeave={() => onLeave(which)}
              />
              {question === 'pay' && !text.trim() ? (
                <div className={styles.lines}>
                  {PAY_LINES.map((line) => (
                    <button key={line} type="button" onClick={() => onChange(which, line)}>
                      {line}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className={styles.foot}>
                <small>{text.length.toLocaleString('en-IN')} characters</small>
                {isChanged(which) && view.texts[which].made ? (
                  <button type="button" onClick={() => onReset(which)}>
                    Undo my changes
                  </button>
                ) : null}
                <CopyButton
                  text={text}
                  label="Copy"
                  variant="quiet"
                  size="sm"
                  about={`the answer to: ${FORM_LABEL[question]}`}
                />
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
