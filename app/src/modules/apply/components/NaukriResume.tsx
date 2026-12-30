'use client';

import { useId, useRef, useState } from 'react';
import {
  endTrialAction,
  saveNaukriResumeAction,
  settleRestoreAction,
  askTrialAction,
} from '@/app/actions/apply';
import { Problem, useRun } from '@/components/forms';
import {
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Dialog,
  Icon,
  useToast,
} from '@/components/ui';
import { writeMoment } from '@/lib/india-time';
import type { NaukriResumeView } from '../profile-resume';
import { RESUME_WORDING } from '../runner-sites';
import styles from './apply.module.css';

const FILE = '/api/ready/usual-resume';

export interface ResumePick {
  mode: 'update' | 'leave' | null;
  usual: 'rolish' | 'file' | null;
}
export const pickOf = ({ mode, usual }: NaukriResumeView): ResumePick => ({ mode, usual });
export const asChoice = (pick: ResumePick) => ({ ...pick, version: RESUME_WORDING.version });
/** What is still open, in words. Null: it can be saved. */
export function openIn({ mode, usual }: ResumePick): string | null {
  if (mode === null) return 'Choose what happens to your Naukri resume.';
  return mode === 'update' && usual === null
    ? 'Choose the resume that goes back on Naukri afterwards.'
    : null;
}

/** Which resume Naukri sends, and which one goes back. Nothing is chosen for them. */
export function ResumeChoice({
  view,
  pick,
  onPick,
}: {
  view: NaukriResumeView;
  pick: ResumePick;
  onPick: (pick: ResumePick) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState(view.fileName);
  const [isBusy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const upload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.set('resume', file);
      const response = await fetch(FILE, { method: 'POST', body });
      const answer = (await response.json().catch(() => null)) as {
        name?: string;
        error?: string;
      } | null;
      if (!response.ok || !answer?.name) {
        setError(answer?.error ?? 'That file could not be saved. Try another.');
      } else {
        setFileName(answer.name);
        onPick({ ...pick, usual: 'file' });
      }
    } catch {
      setError('Not saved. Check your connection.');
    }
    setBusy(false);
  };
  return (
    <div className={styles.form}>
      <fieldset className={styles.options}>
        <legend>{RESUME_WORDING.why}</legend>
        {(['update', 'leave'] as const).map((mode) => (
          <label key={mode}>
            <input
              type="radio"
              name={`${id}-mode`}
              checked={pick.mode === mode}
              onChange={() => onPick({ ...pick, mode })}
            />
            <span>
              <b>{RESUME_WORDING[mode].title}</b>
              {mode === 'update' ? <em>Recommended</em> : null}
              <small>{RESUME_WORDING[mode].text}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {pick.mode === 'update' ? (
        <fieldset className={styles.options}>
          <legend>Your usual one, which goes back</legend>
          <label>
            <input
              type="radio"
              name={`${id}-usual`}
              checked={pick.usual === 'rolish'}
              onChange={() => onPick({ ...pick, usual: 'rolish' })}
            />
            <span>
              <b>My resume in Rolish</b>
              <small>Rolish does not keep the file that is on Naukri now.</small>
            </span>
          </label>
          <label>
            <input
              type="radio"
              name={`${id}-usual`}
              checked={pick.usual === 'file'}
              disabled={isBusy}
              onChange={() => {
                if (fileName) onPick({ ...pick, usual: 'file' });
                else input.current?.click();
              }}
            />
            <span>
              <b>{fileName ?? 'The file I use on Naukri now'}</b>
              <small>PDF, under 2 MB. Rolish may not be able to fetch it from Naukri.</small>
            </span>
          </label>
          <input
            ref={input}
            type="file"
            accept="application/pdf"
            className="visually-hidden"
            tabIndex={-1}
            aria-label="Your usual resume"
            data-testid="usual-resume-file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void upload(file);
            }}
          />
          <Button size="sm" busy={isBusy} onClick={() => input.current?.click()}>
            <Icon name="upload" size="sm" />
            {fileName ? 'Choose another file' : 'Choose the file'}
          </Button>
          <Problem error={error} />
        </fieldset>
      ) : null}
    </div>
  );
}

/** For Naukri in "Job sites": the choice, how it stands, and one try with no application. */
export function NaukriResumeSettings({
  view,
  hasBrowser,
}: {
  view: NaukriResumeView;
  hasBrowser: boolean;
}) {
  const toast = useToast();
  const { pending, error, run, setError } = useRun();
  const [pick, setPick] = useState(pickOf(view));
  const isChanged =
    pick.mode !== view.mode || (pick.mode === 'update' && pick.usual !== view.usual);
  return (
    <section className={styles.part}>
      <h3>Your Naukri resume</h3>
      {isChanged ? null : <Now view={view} hasBrowser={hasBrowser} />}
      <ResumeChoice
        view={view}
        pick={pick}
        onPick={(next) => {
          setPick(next);
          setError(null);
        }}
      />
      <Problem error={error} />
      {isChanged ? (
        <div className={styles.acts}>
          <Button
            variant="primary"
            busy={pending}
            onClick={() => {
              const open = openIn(pick);
              if (open) return setError(open);
              run(
                () => saveNaukriResumeAction(asChoice(pick)),
                () => toast('Saved.'),
              );
            }}
          >
            Save
          </Button>
        </div>
      ) : null}
    </section>
  );
}

const Waits = ({ hasBrowser }: { hasBrowser: boolean }) =>
  hasBrowser ? (
    <>When Chrome is next open on your computer.</>
  ) : (
    <ButtonLink href="/network/side-panel">Connect Chrome</ButtonLink>
  );

/** What is on their Naukri profile as far as Rolish knows, and the one thing to do about it. */
function Now({ view, hasBrowser }: { view: NaukriResumeView; hasBrowser: boolean }) {
  const { pending, error, run } = useRun();
  const back = () => run(() => endTrialAction());
  const again = () => run(() => askTrialAction());
  const card = (title: string, text: React.ReactNode, acts?: React.ReactNode) => (
    <div className={styles.now} role="status">
      <b>{title}</b>
      <div className={styles.quiet}>{text}</div>
      {acts ? <div className={styles.acts}>{acts}</div> : null}
      <Problem error={error} />
    </div>
  );
  if (view.isRunning) return card('Rolish is at your Naukri profile now', 'Watch it in Chrome.');
  if (view.trial === 'asked') {
    return card(
      'Your Naukri resume will be updated',
      <Waits hasBrowser={hasBrowser} />,
      <Button size="sm" busy={pending} onClick={back}>
        Never mind
      </Button>,
    );
  }
  if (view.trial === 'there') {
    return card(
      'It worked. Look at your Naukri profile',
      <>
        Naukri shows {view.triedShown}. Your usual one goes back when you say so, or after a day.
      </>,
      <Button size="sm" variant="primary" busy={pending} onClick={back}>
        Put my usual one back
      </Button>,
    );
  }
  if (view.state === 'failed') return <PutItBack view={view} isPlain />;
  if (view.state === 'job') {
    return view.heldBy
      ? card('A job’s resume is on your profile', 'Your usual one goes back when that one is done.')
      : card('Your usual one goes back next', <Waits hasBrowser={hasBrowser} />);
  }
  return (
    <>
      {view.putBackAt
        ? card(
            `Your usual one went back on ${writeMoment(view.putBackAt)}`,
            view.putBackShown ? `Naukri shows ${view.putBackShown}.` : 'You told us so.',
          )
        : null}
      {view.mode === 'update'
        ? card(
            'Try it',
            'Puts your Rolish resume on your Naukri profile. No application is sent.',
            <Button size="sm" busy={pending} onClick={again}>
              Update my Naukri resume now
            </Button>,
          )
        : null}
    </>
  );
}

/** Rolish could not do it: the person puts it right, with the file at hand. */
export function PutItBack({ view, isPlain }: { view: NaukriResumeView; isPlain?: boolean }) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  const isTrial = view.trial === 'failed';
  const title = isTrial
    ? 'Your Naukri resume could not be updated'
    : 'Put your usual resume back on Naukri';
  const text = isTrial
    ? 'Look at your profile there: Rolish cannot say which resume it shows.'
    : 'Rolish could not do it. Until then recruiters may find one made for a job.';
  const acts = (
    <>
      <p className={styles.quiet}>{text}</p>
      <div className={styles.acts}>
        <ButtonLink href={FILE} size="sm" prefetch={false} download>
          <Icon name="download" size="sm" />
          My usual resume
        </ButtonLink>
        <Button
          size="sm"
          variant="primary"
          busy={pending}
          onClick={() =>
            run(
              () => settleRestoreAction(true),
              () => toast('Good. Your usual one is there.'),
            )
          }
        >
          My usual one is there
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => run(() => (isTrial ? askTrialAction() : settleRestoreAction(false)))}
        >
          Let Rolish try again
        </Button>
      </div>
      <Problem error={error} />
    </>
  );
  if (isPlain) {
    return (
      <div className={styles.now}>
        <b>{title}</b>
        {acts}
      </div>
    );
  }
  return (
    <Card data-edge data-testid="put-it-back">
      <CardHeader title="Needs you" subtitle={title} />
      <CardBody className={styles.form}>{acts}</CardBody>
    </Card>
  );
}

/** For those who switched Naukri on before this could be chosen. Until then nothing is replaced. */
export function AskNaukriResume({ view }: { view: NaukriResumeView }) {
  const toast = useToast();
  const { pending, error, run, setError } = useRun();
  const [isOpen, setOpen] = useState(false);
  const [pick, setPick] = useState(pickOf(view));
  return (
    <>
      <div className={styles.ask} role="group" aria-label="Your Naukri resume">
        <b>Which resume should Naukri send?</b>
        <Button size="sm" variant="primary" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          Choose
        </Button>
      </div>
      <Dialog
        title="Your Naukri resume"
        isSheet
        isOpen={isOpen}
        isLocked={pending}
        onClose={() => {
          setOpen(false);
          setError(null);
        }}
        actions={
          <Button
            variant="primary"
            busy={pending}
            onClick={() => {
              const open = openIn(pick);
              if (open) return setError(open);
              run(
                () => saveNaukriResumeAction(asChoice(pick)),
                () => {
                  setOpen(false);
                  toast('Saved.');
                },
              );
            }}
          >
            Save
          </Button>
        }
      >
        <ResumeChoice
          view={view}
          pick={pick}
          onPick={(next) => {
            setPick(next);
            setError(null);
          }}
        />
        <Problem error={error} />
      </Dialog>
    </>
  );
}
