'use client';

import { useRef, useState } from 'react';
import { saveInsiderProfileAction } from '@/app/actions/insiders';
import { Button, ProgressStrip } from '@/components/ui';
import { formatPaise, SESSION_KINDS, type Topic } from '../constants';
import styles from './insiders.module.css';
import { LengthFields, readDetails, TalkFields, TermFields, WhoFields } from './OfferForms';
import { PersonCard } from './Parts';
import { useRun } from './use-run';

const STEPS = [
  'Who you are',
  'What you talk about',
  'Length and price',
  'What you agree to',
] as const;
const LAST = STEPS.length;
/** The example: an evening of two long calls, every week. */
const LONG = SESSION_KINDS[1];
const A_WEEK = 2;
const WEEKS = 4;

/** What it pays, then four short steps. The card beside them is what candidates will see. */
export function BecomeInsider() {
  const [step, setStep] = useState(0);
  const [shown, setShown] = useState({
    firstName: '',
    roleTitle: '',
    about: '',
    topics: [] as Topic[],
  });
  const [missing, setMissing] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const { pending, error, run } = useRun();

  const goTo = (next: number) => {
    setMissing(null);
    setStep(next);
    requestAnimationFrame(() => title.current?.focus());
  };
  /** The fields of the step that is open, checked before the next one opens. */
  const isComplete = () => {
    const fields = form.current?.querySelectorAll<HTMLInputElement>(
      `[data-step="${step}"] :is(input, textarea)`,
    );
    if (![...(fields ?? [])].every((field) => field.reportValidity())) return false;
    const { topics, languages, sessionMinutes } = readDetails(new FormData(form.current!));
    const wanted =
      step === 2 && topics.length === 0
        ? 'Pick at least one topic.'
        : step === 2 && languages.length === 0
          ? 'Pick at least one language.'
          : step === 3 && sessionMinutes.length === 0
            ? 'Pick at least one length.'
            : null;
    setMissing(wanted);
    return !wanted;
  };

  return (
    <div className={styles.become}>
      <div className={styles.becomeMain}>
        {step === 0 ? (
          <div className={styles.pitch}>
            <h2>Get paid to talk about where you work</h2>
            <dl>
              {SESSION_KINDS.map((kind) => (
                <div key={kind.minutes}>
                  <dt>{kind.minutes} minutes</dt>
                  <dd>{formatPaise(kind.payoutPaise)}</dd>
                </div>
              ))}
            </dl>
            <p className={styles.evening}>
              <strong>{formatPaise(LONG.payoutPaise * A_WEEK * WEEKS)}</strong>
              <span>
                in {WEEKS} weeks, if two {LONG.minutes}-minute calls are booked on one evening a
                week
              </span>
            </p>
            <p>
              At the usual prices. You pick yours, and the times. Set up now, before booking opens.
            </p>
            <Button variant="primary" onClick={() => goTo(1)}>
              Start
            </Button>
          </div>
        ) : null}
        <form
          ref={form}
          noValidate
          hidden={step === 0}
          className={styles.steps}
          onChange={(event) => {
            setMissing(null);
            const now = readDetails(new FormData(event.currentTarget));
            setShown({
              firstName: String(now.firstName ?? '').trim(),
              roleTitle: String(now.roleTitle ?? '').trim(),
              about: String(now.about ?? '').trim(),
              topics: now.topics as Topic[],
            });
          }}
          onSubmit={(event) => {
            event.preventDefault();
            if (!isComplete()) return;
            if (step < LAST) {
              goTo(step + 1);
              return;
            }
            const input = readDetails(new FormData(event.currentTarget));
            run(() => saveInsiderProfileAction(input));
          }}
        >
          <ProgressStrip
            label={`Step ${Math.max(step, 1)} of ${LAST}`}
            value={step}
            of={LAST}
            isLabelShown
          />
          <h2 ref={title} tabIndex={-1}>
            {STEPS[Math.max(step, 1) - 1]}
          </h2>
          <div data-step="1" hidden={step !== 1}>
            <WhoFields own={null} />
          </div>
          <div data-step="2" hidden={step !== 2}>
            <TalkFields own={null} />
          </div>
          <div data-step="3" hidden={step !== 3}>
            <LengthFields own={null} />
          </div>
          <div data-step="4" hidden={step !== 4}>
            <TermFields own={null} />
          </div>
          {missing || error ? (
            <p className={styles.error} role="alert">
              {missing ?? error}
            </p>
          ) : null}
          <div className={styles.stepFoot}>
            <Button variant="ghost" disabled={pending} onClick={() => goTo(step - 1)}>
              Back
            </Button>
            <Button type="submit" variant="primary" busy={pending}>
              {step === LAST ? 'Save and continue' : 'Next'}
            </Button>
          </div>
        </form>
      </div>
      <div className={styles.preview}>
        <p className={styles.small}>What candidates will see</p>
        <PersonCard
          level="p"
          firstName={shown.firstName || 'Your name'}
          roleTitle={shown.roleTitle || 'Your role'}
          companyName="Your company"
          about={shown.about}
          topics={shown.topics}
          foot={<span>Never your full name or email</span>}
        />
      </div>
    </div>
  );
}
