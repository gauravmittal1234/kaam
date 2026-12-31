'use client';

import { useState } from 'react';
import {
  answerTaskAction,
  sayAppliedAction,
  settleTaskAction,
  stopTaskAction,
} from '@/app/actions/apply';
import { Problem, useRun } from '@/components/forms';
import {
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Field,
  Icon,
  SelectField,
  useToast,
} from '@/components/ui';
import type { TaskView } from '../queue';
import type { Need } from '../runner-contract';
import { isPortal, nameOf, placeName, pressesOn } from '../runner-sites';
import styles from './apply.module.css';

/** One approved application: where it stands, and the one thing it waits for. */
export function TaskPanel({ task, hasBrowser }: { task: TaskView; hasBrowser: boolean }) {
  switch (task.state) {
    case 'approved':
    case 'running':
    case 'submitting':
      return <OnItsWay task={task} hasBrowser={hasBrowser} />;
    case 'unconfirmed':
      return <DidItGo task={task} />;
    case 'needs_you':
      return task.reason === 'question' && task.questions.length > 0 ? (
        <Questions task={task} />
      ) : (
        <OverToYou task={task} />
      );
    default:
      return null;
  }
}

const STEPS = [
  { state: 'approved', name: 'In line' },
  { state: 'running', name: 'Filling in' },
  { state: 'submitting', name: 'Sending' },
] as const;

function OnItsWay({ task, hasBrowser }: { task: TaskView; hasBrowser: boolean }) {
  const { pending, error, run } = useRun();
  const isByHandSite = pressesOn(task.site) === 'by_hand';
  const at = STEPS.findIndex(({ state }) => state === task.state);
  return (
    <Card data-edge>
      <CardHeader
        title={
          task.state === 'approved'
            ? isByHandSite
              ? 'In line to be opened'
              : 'In line to be sent'
            : task.isUpdatingResume
              ? 'Updating your Naukri resume'
              : task.state === 'running'
                ? `${isByHandSite ? 'Opening' : 'Filling in'} ${placeName(task.site)}`
                : 'Sending it now'
        }
        subtitle={
          task.state === 'approved'
            ? task.waitsFor
              ? `It waits until you are done with ${task.waitsFor.title}. Naukri keeps one resume at a time.`
              : hasBrowser
                ? task.isInChrome
                  ? 'It goes when Chrome is next open on your computer.'
                  : `Let Chrome open ${nameOf(task.site)}, in the Rolish panel, and it goes from there.`
                : 'Connect Chrome on your computer, and it goes from there.'
            : 'You can watch it in your Chrome.'
        }
      />
      <CardBody className={styles.form}>
        <ol className={styles.steps} data-at={at}>
          {STEPS.map(({ state, name }, place) => (
            <li
              key={state}
              data-done={place < at || undefined}
              aria-current={place === at ? 'step' : undefined}
            >
              {name}
            </li>
          ))}
        </ol>
        <div className={styles.acts}>
          {task.waitsFor ? (
            <ButtonLink href={`/ready/${task.waitsFor.roleId}`} variant="primary">
              Open that one
            </ButtonLink>
          ) : null}
          {task.state === 'approved' && !hasBrowser ? (
            <ButtonLink href="/network/side-panel" variant="primary">
              Connect Chrome
            </ButtonLink>
          ) : null}
          {task.state === 'submitting' ? null : (
            <Button
              variant="quiet"
              busy={pending}
              onClick={() => run(() => stopTaskAction(task.id))}
            >
              Stop
            </Button>
          )}
        </div>
        <Problem error={error} />
      </CardBody>
    </Card>
  );
}

const Open = ({
  task,
  label,
  isMain,
  onOpen,
}: {
  task: TaskView;
  label: string;
  isMain?: boolean;
  onOpen?: () => void;
}) => (
  <ButtonLink
    href={task.url}
    target="_blank"
    rel="noopener noreferrer"
    variant={isMain ? 'primary' : 'quiet'}
    {...(onOpen ? { onClick: onOpen } : {})}
  >
    {label}
    <Icon name="external" size="sm" />
  </ButtonLink>
);

function DidItGo({ task }: { task: TaskView }) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  const place = placeName(task.site);
  return (
    <Card data-edge>
      <CardHeader
        title="Did it go through?"
        subtitle={`It was sent, and ${place} did not say if it arrived. Look there${isPortal(task.site) ? '' : ', or in your email'}. We will not send it again by ourselves.`}
      />
      <CardBody className={styles.form}>
        <div className={styles.acts}>
          <Button
            variant="primary"
            busy={pending}
            onClick={() =>
              run(
                () => settleTaskAction(task.id, true),
                () => toast('Applied. It is in Applications.'),
              )
            }
          >
            Yes, it is there
          </Button>
          <Button
            variant="quiet"
            disabled={pending}
            onClick={() => run(() => settleTaskAction(task.id, false))}
          >
            No, it is not
          </Button>
          <Open task={task} label="Look" />
        </div>
        <Problem error={error} />
      </CardBody>
    </Card>
  );
}

function OverToYou({ task }: { task: TaskView }) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  const [isOpened, setOpened] = useState(false);
  const again = () => run(() => answerTaskAction(task.id, { answers: [] }));
  const isSignIn = task.reason === 'sign_in';
  const isSend = task.reason === 'send';
  const isByHand = task.reason === 'by_hand';
  const place = placeName(task.site);
  const says = saysOf(task.reason, place, pressesOn(task.site) === 'person');
  return (
    <Card data-edge data-testid="needs-you">
      <CardHeader title={says.title} subtitle={says.text} />
      <CardBody className={styles.form}>
        <div className={styles.acts}>
          {isSend ? null : (
            <Open
              task={task}
              label={isSignIn ? `Open ${place}` : 'Open the job'}
              isMain={!isSignIn || !isOpened}
              onOpen={() => setOpened(true)}
            />
          )}
          {isSignIn ? (
            <Button variant={isOpened ? 'primary' : 'quiet'} busy={pending} onClick={again}>
              I have signed in
            </Button>
          ) : (
            <Button
              variant={isSend ? 'primary' : 'quiet'}
              busy={pending}
              onClick={() =>
                run(
                  () => sayAppliedAction(task.roleId, true),
                  () => toast('Applied. It is in Applications.'),
                )
              }
            >
              {isSend ? 'I pressed send' : isByHand ? 'Yes, I sent it' : 'I applied'}
            </Button>
          )}
          {isByHand ? (
            <ButtonLink href="/ready" variant="ghost">
              Not yet
            </ButtonLink>
          ) : null}
          {task.reason !== null && AGAIN.includes(task.reason) ? (
            <Button variant="ghost" disabled={pending} onClick={again}>
              {isSend ? 'Fill it in again' : 'Let Rolish try again'}
            </Button>
          ) : null}
          {task.reason === 'resume_not_updated' ? (
            <ButtonLink href={`/api/ready/${task.roleId}/naukri`} prefetch={false} download>
              Its resume
            </ButtonLink>
          ) : null}
          {isByHand ? null : (
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => run(() => stopTaskAction(task.id))}
            >
              Skip this job
            </Button>
          )}
          {task.reason === 'blocked' ? (
            <ButtonLink href="/ready/sites" variant="ghost">
              Job sites
            </ButtonLink>
          ) : null}
        </div>
        <Problem error={error} />
      </CardBody>
    </Card>
  );
}
/** Where another try can end differently. */
const AGAIN: readonly Need[] = ['changed_page', 'resume_not_updated', 'captcha', 'code', 'send'];

function saysOf(
  reason: Need | null,
  place: string,
  isAlways: boolean,
): { title: string; text: string } {
  switch (reason) {
    case 'sign_in':
      return {
        title: `Sign in to ${place}`,
        text: 'In Chrome on your computer. Rolish never sees your password.',
      };
    case 'captcha':
      return {
        title: 'One check only you can do',
        text: `${capital(place)} wants to see that you are a person. Finish it there.`,
      };
    case 'code':
      return {
        title: 'Enter the code they sent you',
        text: `${capital(place)} sent it to your phone or email. Enter it there, not here.`,
      };
    case 'send':
      return {
        title: 'Filled in. You press send',
        text: isAlways
          ? `The form waits in Chrome on your computer. On ${place} the last press is always yours.`
          : `The form waits in Chrome on your computer. Once ${place} confirms one, Rolish sends the next ones.`,
      };
    case 'by_hand':
      return {
        title: 'Did you send it?',
        text: `On ${place} you fill in the form. Your resume and answers are below.`,
      };
    case 'other_site':
      return {
        title: 'They take applications on another site',
        text: `${capital(place)} sends you on to it. Your resume and answers are below.`,
      };
    case 'resume_not_updated':
      return {
        title: 'Your Naukri resume was not updated',
        text: 'Nothing was sent. Put the resume for this job on your profile and apply there, or let Rolish try again.',
      };
    case 'blocked':
      return {
        title: `${capital(place)} told us to stop`,
        text: 'Rolish is off there until you turn it on again. You can still open the job and apply.',
      };
    default:
      return {
        title: 'This one needs you to finish it',
        text: `Rolish did not find its way on ${place}. Your resume and answers are below.`,
      };
  }
}
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** About one company: right for this form, and wrong for the next. */
const isAboutThem = (question: string, company: string) =>
  /\b(?:why|our|us|this (?:role|job|position|company))\b/i.test(question) ||
  question.toLowerCase().includes(company.toLowerCase());

function Questions({ task }: { task: TaskView }) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  const [given, setGiven] = useState(() =>
    task.questions.map(({ question, options, known }) => ({
      question,
      answer: !options?.length || options.includes(known) ? known : '',
      isKept: !isAboutThem(question, task.company),
    })),
  );
  const set = (place: number, change: { answer?: string; isKept?: boolean }) =>
    setGiven(given.map((one, index) => (index === place ? { ...one, ...change } : one)));
  return (
    <Card data-edge data-testid="needs-you">
      <CardHeader
        title={
          task.questions.length === 1 ? 'They ask one more thing' : 'They ask a few more things'
        }
        subtitle="Answer, and the application goes on."
      />
      <CardBody>
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            run(
              () => answerTaskAction(task.id, { answers: given }),
              () => toast('Back in line.'),
            );
          }}
        >
          {task.questions.map(({ question, options }, place) => {
            const { answer, isKept } = given[place]!;
            const field = {
              label: question,
              name: `answer-${place}`,
              required: true,
              missing: 'Answer this one.',
              value: answer,
              onChange: (event: { target: { value: string } }) =>
                set(place, { answer: event.target.value }),
            };
            return (
              <div key={question} className={styles.question}>
                {options?.length ? (
                  <SelectField {...field}>
                    <option value="">Choose</option>
                    {options.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </SelectField>
                ) : (
                  <Field {...field} maxLength={1000} autoComplete="off" />
                )}
                <label className={styles.tick}>
                  <input
                    type="checkbox"
                    checked={isKept}
                    onChange={(event) => set(place, { isKept: event.target.checked })}
                  />
                  Use it when others ask the same
                </label>
              </div>
            );
          })}
          <Problem error={error} />
          <div className={styles.acts}>
            <Button type="submit" variant="primary" busy={pending}>
              Save and go on
            </Button>
            <Button
              variant="quiet"
              disabled={pending}
              onClick={() => run(() => stopTaskAction(task.id))}
            >
              Stop
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
