'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteFitPageAction,
  publishFitPageAction,
  readFitAgainAction,
  saveFitPageAction,
  takeDownFitPageAction,
} from '@/app/actions/fit';
import { ConfirmButton, Problem, reach, useRun } from '@/components/forms';
import {
  Badge,
  Button,
  Dialog,
  Icon,
  PageHeader,
  Segmented,
  Stack,
  TextAreaField,
  useToast,
} from '@/components/ui';
import type { PageContact, ResumeSettings, ResumeSource } from '@/modules/resumes/types';
import { answerOf, buildPage } from '../build';
import { finder, ownPlaces, type OwnPlace } from '../lines';
import {
  ANSWER_LABEL,
  ANSWERS,
  MOST_PROOFS,
  NOTE_MAX,
  type Ask,
  type Draft,
  type FitState,
} from '../types';
import { FitPageView, type Pick } from './FitPageView';
import styles from './fit-editor.module.css';

const SAVE_AFTER_MS = 600;
const REACH: { key: keyof PageContact; label: string }[] = [
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Phone' },
  { key: 'links', label: 'Links' },
  { key: 'city', label: 'City' },
];

/** The page as the company will see it, and beside it the few things that change it. */
export function FitEditor({
  state,
  draft: initial,
  source,
  settings,
  job,
  logos,
  viewsText,
}: {
  state: FitState;
  draft: Draft;
  source: ResumeSource;
  settings: ResumeSettings;
  job: { roleTitle: string; companyName: string };
  logos: Record<string, string>;
  /** "No views yet." or "3 views, the latest on 30 Dec, 14:10." */
  viewsText: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const { draft, change, flush, saveError, hasUnsent } = useDraft(state.id, initial);
  const publish = useRun();
  const again = useRun();
  const [picked, setPicked] = useState<Pick>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [side, setSide] = useState<'page' | 'edit'>('page');

  const places = useMemo(() => ownPlaces(source, settings), [source, settings]);
  const page = useMemo(
    () => buildPage(source, settings, draft, job),
    [source, settings, draft, job],
  );
  // The page puts must-haves first and leaves some off, so its rows are counted the same way.
  const onPage = useMemo(() => {
    const all = draft.asks.filter((ask) => ask.isMust || !ask.isOff);
    return [...all.filter((ask) => ask.isMust), ...all.filter((ask) => !ask.isMust)];
  }, [draft.asks]);
  const openAsk = (id: string | null) => {
    setOpen(id);
    const at = onPage.findIndex((ask) => ask.id === id);
    setPicked(at >= 0 ? { ask: at } : null);
  };
  const pickOnPage = (next: Pick) => {
    setPicked(next);
    setOpen(next && 'ask' in next ? (onPage[next.ask]?.id ?? null) : null);
  };
  const setAsk = (id: string, next: Partial<Ask>) =>
    change((now) => ({
      ...now,
      asks: now.asks.map((ask) => (ask.id === id ? { ...ask, ...next } : ask)),
    }));
  const move = (id: string, step: -1 | 1) =>
    change((now) => {
      const asks = [...now.asks];
      const at = asks.findIndex((ask) => ask.id === id);
      let to = at + step;
      while (asks[to] && asks[to]!.isMust !== asks[at]!.isMust) to += step;
      if (at < 0 || !asks[to]) return now;
      [asks[at], asks[to]] = [asks[to]!, asks[at]!];
      return { ...now, asks };
    });

  const isBehind = state.isLive && (state.isBehind || hasUnsent);
  const put = () =>
    publish.run(
      async () =>
        (await flush())
          ? publishFitPageAction(state.id)
          : { ok: false as const, error: 'Your changes were not saved. Try again.' },
      () => toast(state.isLive ? 'The page is up to date.' : 'Published. The link is ready.'),
    );
  const values: Record<keyof PageContact, string> = {
    email: settings.contact.email,
    phone: settings.contact.phone,
    links: settings.contact.links.filter(Boolean).join(', '),
    city: settings.contact.city ?? source.location ?? '',
  };

  const alsoOn =
    [
      ...REACH.filter(({ key }) => draft.contact[key] && values[key]).map(({ label }) => label),
      ...(draft.showsFile ? ['Resume'] : []),
      ...(draft.showsCase && state.hasCase ? ['Case study'] : []),
    ].join(', ') || 'No way to reach you yet';

  return (
    <Stack>
      <PageHeader
        back={{ href: '/job-pages', label: 'Pages for a job' }}
        title="Your page for this job"
        subtitle={
          <>
            {state.jobHref ? <Link href={state.jobHref}>{job.roleTitle}</Link> : job.roleTitle},{' '}
            {job.companyName}
          </>
        }
        actions={
          state.isLive && !isBehind ? (
            <Badge tone="green">Live</Badge>
          ) : (
            <Button variant="primary" busy={publish.pending} onClick={put}>
              {state.isLive ? 'Update the page' : 'Publish'}
            </Button>
          )
        }
      />
      <Problem error={publish.error ?? again.error ?? saveError} />
      {state.isOldReading ? (
        <p className={styles.notice} role="status">
          <span>The posting or your profile changed since this page was made.</span>
          <Button
            size="sm"
            busy={again.pending}
            disabled={state.readsLeft === 0}
            onClick={() =>
              again.run(async () => {
                await flush();
                return readFitAgainAction(state.id);
              })
            }
          >
            Match them again
          </Button>
        </p>
      ) : null}
      {state.jobHref && state.isJobOpen ? null : (
        <p className={styles.notice}>
          This job is no longer listed. Your page stays up until you take it down.
        </p>
      )}

      <div className={styles.sides}>
        <Segmented
          label="What to look at"
          isBlock
          options={[
            { value: 'page', label: 'The page' },
            { value: 'edit', label: 'Change it' },
          ]}
          current={side}
          onChange={setSide}
        />
      </div>

      <div className={styles.work} data-side={side}>
        <div className={styles.seen} data-testid="fit-preview">
          <FitPageView
            page={page}
            logos={logos}
            casePath={draft.showsCase && state.hasCase ? '#' : null}
            filePath={draft.showsFile ? '#' : null}
            picked={picked}
            onPick={pickOnPage}
            isPreview
          />
        </div>

        <div className={styles.panel} data-page-first>
          {state.isLive && state.url ? (
            <LiveLink id={state.id} url={state.url} viewsText={viewsText} isBehind={isBehind} />
          ) : null}

          <details className={styles.also}>
            <summary>
              <b>Also on it</b>
              <span>{alsoOn}</span>
            </summary>
            <fieldset className={styles.ticks}>
              <legend className="visually-hidden">Ways to reach you, and files</legend>
              {REACH.map(({ key, label }) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={draft.contact[key] && values[key] !== ''}
                    disabled={values[key] === ''}
                    onChange={(event) =>
                      change((now) => ({
                        ...now,
                        contact: { ...now.contact, [key]: event.target.checked },
                      }))
                    }
                  />
                  <span>
                    {label}
                    <small>{values[key] || 'Not on your resume'}</small>
                  </span>
                </label>
              ))}
              <label>
                <input
                  type="checkbox"
                  checked={draft.showsFile}
                  onChange={(event) =>
                    change((now) => ({ ...now, showsFile: event.target.checked }))
                  }
                />
                <span>
                  Your resume, PDF
                  <small>With the contact lines ticked here</small>
                </span>
              </label>
              {state.hasCase ? (
                <label>
                  <input
                    type="checkbox"
                    checked={draft.showsCase}
                    onChange={(event) =>
                      change((now) => ({ ...now, showsCase: event.target.checked }))
                    }
                  />
                  <span>
                    The case study
                    <small>From your pitch for this job</small>
                  </span>
                </label>
              ) : null}
            </fieldset>
          </details>

          <section className={styles.part}>
            <h2>What they ask for</h2>
            <p className={styles.help}>
              Open one to change its proof, add a note, or say it is not there yet.
            </p>
            <ol className={styles.asks}>
              {[
                ...draft.asks.filter((ask) => ask.isMust),
                ...draft.asks.filter((ask) => !ask.isMust),
              ].map((ask, index, all) => (
                <AskItem
                  key={ask.id}
                  ask={ask}
                  places={places}
                  isOpen={open === ask.id}
                  isFirst={all[index - 1]?.isMust !== ask.isMust}
                  isLast={all[index + 1]?.isMust !== ask.isMust}
                  onOpen={() => openAsk(open === ask.id ? null : ask.id)}
                  onChange={(next) => setAsk(ask.id, next)}
                  onMove={(step) => move(ask.id, step)}
                />
              ))}
            </ol>
          </section>

          <p className={styles.quiet}>
            Only people with the link can open it. It never shows your pay, your fit score or other
            jobs.
          </p>
          <ConfirmButton
            label="Delete this page"
            title="Delete this page?"
            question="The link stops working for good, and your notes on it are gone."
            confirmLabel="Delete it"
            isDestructive
            action={() =>
              deleteFitPageAction(state.id).then((done) => {
                if (done.ok) router.push('/job-pages');
                return done;
              })
            }
          />
        </div>
      </div>
    </Stack>
  );
}

/** Kept as they go. What is on the screen is always ahead of, or the same as, what is saved. */
function useDraft(pageId: number, initial: Draft) {
  const [draft, setDraft] = useState(initial);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [hasUnsent, setUnsent] = useState(false);
  const latest = useRef(initial);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seen = useRef(initial);
  const save = async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const { asks, contact, showsFile, showsCase } = latest.current;
    const result = await reach(() =>
      saveFitPageAction(pageId, {
        asks: asks.map(({ id, answer, proofs, note, isOff }) => ({
          id,
          answer,
          proofs,
          note,
          isOff,
        })),
        contact,
        showsFile,
        showsCase,
      }),
    );
    setSaveError(result.ok ? null : result.error);
    return result.ok;
  };
  const change = (next: (now: Draft) => Draft) => {
    latest.current = next(latest.current);
    setDraft(latest.current);
    setUnsent(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), SAVE_AFTER_MS);
  };
  useEffect(() => {
    // Read again, or published: the server's version, unless they are typing.
    if (seen.current === initial) return;
    seen.current = initial;
    if (timer.current) return;
    latest.current = initial;
    setDraft(initial);
    setUnsent(false);
  }, [initial]);
  return {
    draft,
    change,
    saveError,
    hasUnsent,
    flush: () => (timer.current ? save() : Promise.resolve(saveError === null || save())),
  };
}

function LiveLink({
  id,
  url,
  viewsText,
  isBehind,
}: {
  id: number;
  url: string;
  viewsText: string;
  isBehind: boolean;
}) {
  const toast = useToast();
  return (
    <section className={styles.part} data-testid="fit-link">
      <h2>{isBehind ? 'Live, with an older version' : 'Live'}</h2>
      <p className={styles.url}>{url}</p>
      <div className={styles.acts}>
        <Button
          size="sm"
          onClick={() =>
            void navigator.clipboard.writeText(url).then(
              () => toast('Link copied.'),
              () => toast('Your browser did not allow it. Select the link and copy it.'),
            )
          }
        >
          <Icon name="copy" size="sm" />
          Copy link
        </Button>
        <a href={url} target="_blank" rel="noopener noreferrer">
          Open it
        </a>
        <ConfirmButton
          label="Take down"
          title="Take the page down?"
          question="The link stops working at once. Publish again and the same link works."
          confirmLabel="Take it down"
          action={() => takeDownFitPageAction(id)}
        />
      </div>
      <details className={styles.views}>
        <summary>{viewsText}</summary>
        <p>
          A view may be an automated scanner, not a person: mail systems often open links to check
          them. We count visits and their times only. We do not record who looked.
        </p>
      </details>
    </section>
  );
}

function AskItem({
  ask,
  places,
  isOpen,
  isFirst,
  isLast,
  onOpen,
  onChange,
  onMove,
}: {
  ask: Ask;
  places: OwnPlace[];
  isOpen: boolean;
  isFirst: boolean;
  isLast: boolean;
  onOpen: () => void;
  onChange: (next: Partial<Ask>) => void;
  onMove: (step: -1 | 1) => void;
}) {
  const [isChoosing, setChoosing] = useState(false);
  const find = useMemo(() => finder(places), [places]);
  const found = ask.proofs.flatMap((id) => {
    const one = find(id);
    return one ? [{ id, ...one }] : [];
  });
  const answer = answerOf(ask.answer, found, ask.note);
  const item = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // Opened from the page beside it, it can be out of sight here. Only the panel moves.
    if (isOpen) item.current?.scrollIntoView({ block: 'nearest' });
  }, [isOpen]);
  const mark = !ask.isMust && ask.isOff ? 'Left off' : ANSWER_LABEL[answer];
  const problem =
    ask.answer === 'proven' && answer === 'partly'
      ? 'A name in your list of skills is part of the way. Choose a line of work to show it.'
      : ask.answer === 'proven' && answer === 'gap'
        ? 'Nothing shows it yet, so the page says “Not yet”. Choose a line of yours.'
        : ask.answer === 'partly' && answer === 'gap'
          ? 'Choose a line of yours or write a note. Until then the page says “Not yet”.'
          : null;
  return (
    <li ref={item} className={styles.ask} data-open={isOpen || undefined}>
      <button type="button" className={styles.askHead} aria-expanded={isOpen} onClick={onOpen}>
        <span>{ask.text}</span>
        <small data-answer={mark === 'Left off' ? 'off' : answer}>
          {ask.isMust ? mark : `${mark}, nice to have`}
        </small>
      </button>
      {isOpen ? (
        <div className={styles.askBody}>
          <Segmented
            label="Your answer"
            isBlock
            options={ANSWERS.map((value) => ({ value, label: ANSWER_LABEL[value] }))}
            current={ask.answer}
            onChange={(value) => onChange({ answer: value })}
          />
          {ask.answer === 'gap' ? null : (
            <div className={styles.proofs}>
              {found.map(({ id, text, where }) => (
                <p key={id}>
                  {text}
                  {where ? <small>{where}</small> : null}
                </p>
              ))}
              <Button size="sm" onClick={() => setChoosing(true)}>
                {found.length > 0 ? 'Change the proof' : 'Choose the proof'}
              </Button>
            </div>
          )}
          {problem ? <p className={styles.problem}>{problem}</p> : null}
          <TextAreaField
            label={ask.answer === 'gap' ? 'What you have instead (optional)' : 'A note (optional)'}
            name={`note-${ask.id}`}
            rows={2}
            maxLength={NOTE_MAX}
            value={ask.note}
            placeholder={ask.answer === 'gap' ? 'I have used something close to it: …' : undefined}
            onChange={(event) => onChange({ note: event.target.value })}
          />
          <div className={styles.moves}>
            <Button size="sm" variant="quiet" disabled={isFirst} onClick={() => onMove(-1)}>
              Move up
            </Button>
            <Button size="sm" variant="quiet" disabled={isLast} onClick={() => onMove(1)}>
              Move down
            </Button>
            {ask.isMust ? null : (
              <Button size="sm" variant="quiet" onClick={() => onChange({ isOff: !ask.isOff })}>
                {ask.isOff ? 'Put it on the page' : 'Leave it off'}
              </Button>
            )}
          </div>
          <ChooseProof
            ask={ask}
            places={places}
            isOpen={isChoosing}
            onClose={() => setChoosing(false)}
            onChoose={(proofs) => {
              onChange({ proofs });
              setChoosing(false);
            }}
          />
        </div>
      ) : null}
    </li>
  );
}

/** Their own lines and nothing else, as they stand on the resume. */
function ChooseProof({
  ask,
  places,
  isOpen,
  onClose,
  onChoose,
}: {
  ask: Ask;
  places: OwnPlace[];
  isOpen: boolean;
  onClose: () => void;
  onChoose: (proofs: string[]) => void;
}) {
  const [chosen, setChosen] = useState<string[]>(ask.proofs);
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) setChosen(ask.proofs);
  }
  const toggle = (id: string) =>
    setChosen((now) => (now.includes(id) ? now.filter((each) => each !== id) : [...now, id]));
  const isFull = chosen.length >= MOST_PROOFS;
  const tick = (id: string, text: string) => (
    <label key={id}>
      <input
        type="checkbox"
        checked={chosen.includes(id)}
        disabled={isFull && !chosen.includes(id)}
        onChange={() => toggle(id)}
      />
      <span>{text}</span>
    </label>
  );
  return (
    <Dialog
      title="What shows it?"
      size="wide"
      isOpen={isOpen}
      onClose={onClose}
      actions={
        <>
          <Button variant="primary" onClick={() => onChoose(chosen)}>
            Use {chosen.length === 1 ? 'this line' : `these ${chosen.length}`}
          </Button>
          <Button variant="quiet" onClick={onClose}>
            Go back
          </Button>
        </>
      }
    >
      <div className={styles.choose}>
        <p className={styles.wanted}>
          They ask for: <b>{ask.text}</b>
        </p>
        <p className={styles.help}>
          Up to {MOST_PROOFS} lines from your resume. To word one differently, change it in{' '}
          <Link href="/profile">your profile</Link>.
        </p>
        {places.map((place) => (
          <fieldset key={place.id} data-kind={place.kind}>
            <legend>{[place.title, place.org].filter(Boolean).join(', ')}</legend>
            {place.kind === 'job'
              ? tick(place.id, `The whole job${place.dates ? `, ${place.dates}` : ''}`)
              : place.kind === 'study' || place.kind === 'project'
                ? tick(place.id, place.dates ? `All of it, ${place.dates}` : 'All of it')
                : null}
            {place.lines.map(({ id, text }) => tick(id, text))}
          </fieldset>
        ))}
      </div>
    </Dialog>
  );
}
