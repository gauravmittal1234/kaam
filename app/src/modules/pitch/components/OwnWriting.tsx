'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  keepEarlierDraftAction,
  keepTheRestAction,
  letRolishWriteAction,
  pasteOwnDraftAction,
} from '@/app/actions/pitches';
import { Problem, useRun } from '@/components/forms';
import { Button, Icon, Segmented, TextAreaField, useToast } from '@/components/ui';
import { whatToFixText } from '../own/fix';
import type { OwnProblem } from '../own/shape';
import styles from './own.module.css';
import { usePitchStatus } from './PitchControls';
import { useWorkspace } from './Workspace';

/** What to say to an assistant that is connected. Short enough to say, or to type on a phone. */
const ASK = 'Write the pitch that is waiting for me on Rolish.';
const ASK_TO_FIX = 'Put right what Rolish refused in my pitch.';
/** As long as anything that is taken in. */
const PASTE_LIMIT = 80_000;
/** It can wait for days, so it asks less often than while we write. */
const LOOK_EVERY_MS = 5000;

const CANNOT_COPY = 'Your browser did not allow copying. Select the text and copy it yourself.';

function CopyButton({
  text,
  label,
  isMain,
  testId,
}: {
  text: string;
  label: string;
  isMain?: boolean;
  testId?: string;
}) {
  const toast = useToast();
  const [isCopied, setCopied] = useState(false);
  return (
    <Button
      variant={isMain ? 'primary' : 'outline'}
      data-testid={testId}
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => toast(CANNOT_COPY),
        )
      }
    >
      <Icon name={isCopied ? 'check' : 'copy'} size="sm" />
      {isCopied ? 'Copied' : label}
    </Button>
  );
}

export interface OwnWritingProps {
  pitchId: number;
  companyName: string;
  /** The whole brief, as one text. */
  brief: string;
  /** Company pages in it. */
  pageCount: number;
  hasPost: boolean;
  /** What was refused in the last draft. */
  problems: OwnProblem[];
  heldAt: number | null;
  /** Connected apps that may save a draft, by name. */
  apps: string[];
  /** An app is connected, but it may only read. */
  isReadOnly: boolean;
  /** Rolish can write it instead: drafting is on, and the plan has one left. */
  canRolish: boolean;
  hasEarlier: boolean;
}

/**
 * The pitch waits for the person's own AI. Two ways that end in the same place: ask an assistant
 * that is connected, or copy the brief into any chat and paste the answer back. If some of it is
 * refused, that comes first, with one press to copy what to fix.
 */
export function OwnWriting(props: OwnWritingProps) {
  const { pitchId, heldAt, apps, companyName } = props;
  /** The last answer pasted could not be read at all: nothing of it is kept, only why. */
  const [unread, setUnread] = useState<OwnProblem[]>([]);
  const problems = unread.length > 0 ? unread : props.problems;
  const [hasPasted, setPasted] = useState(false);
  const { arrive } = useWorkspace();
  const toast = useToast();
  usePitchStatus(
    pitchId,
    (polled) => {
      if (polled.status === 'needs_review') arrive();
      return polled.status !== 'drafting' || polled.stage !== 'waiting' || polled.heldAt !== heldAt;
    },
    { everyMs: LOOK_EVERY_MS, since: heldAt ?? 0 },
  );
  const [way, setWay] = useState<'ask' | 'paste'>(apps.length > 0 ? 'ask' : 'paste');
  const [text, setText] = useState('');
  const { pending, error, run } = useRun();
  const isRefused = problems.length > 0;

  const taken = (result: { isSaved: boolean; isHeld: boolean; problems: OwnProblem[] }) => {
    setText('');
    setUnread(result.isSaved || result.isHeld ? [] : result.problems);
    setPasted(true);
    if (!result.isSaved) return;
    arrive();
    toast('Your draft is in. Read it before it goes anywhere.');
  };
  const paste = (
    <form
      className={styles.paste}
      onSubmit={(event) => {
        event.preventDefault();
        run(() => pasteOwnDraftAction(pitchId, text), taken);
      }}
    >
      <TextAreaField
        name="answer"
        label={isRefused ? 'Paste its new answer here' : 'Paste its answer here'}
        rows={6}
        value={text}
        maxLength={PASTE_LIMIT}
        onChange={(event) => setText(event.target.value)}
        hint="All of it, as it came. We find the parts."
      />
      <Problem error={error} />
      <div>
        <Button
          type="submit"
          variant={text.trim() ? 'primary' : 'outline'}
          busy={pending}
          disabled={text.trim() === ''}
        >
          Check it and make my draft
        </Button>
      </div>
    </form>
  );

  return (
    <section className={styles.own} data-testid="own-writing" aria-labelledby="own-title">
      <div className={styles.main}>
        {isRefused ? (
          <Refused pitchId={pitchId} problems={problems} takesFocus={hasPasted} />
        ) : (
          <header>
            <h2 id="own-title">Ready for your AI to write</h2>
            <p>
              We have read what we could about {companyName}. Your AI writes the email, the case
              study and the resume. We check them, and you read them before anything goes.
            </p>
          </header>
        )}
        <Segmented
          label="How your AI gets it"
          options={[
            { value: 'paste', label: 'Copy and paste' },
            { value: 'ask', label: 'Ask a connected app' },
          ]}
          current={way}
          onChange={setWay}
          isBlock
        />
        {way === 'ask' ? (
          <AskTheApp {...props} problems={problems} />
        ) : isRefused ? (
          <ol className={styles.steps} key="fix">
            <li>
              <h3>Copy what to fix</h3>
              <p>Each point says why it was refused and what your profile says instead.</p>
              <CopyButton
                isMain={!text.trim()}
                testId="copy-fixes"
                text={whatToFixText(problems)}
                label="Copy what to fix"
              />
            </li>
            <li>
              <h3>Paste it into the same chat</h3>
              <p>The chat still has the brief, so it knows your profile.</p>
            </li>
            <li>{paste}</li>
          </ol>
        ) : (
          <ol className={styles.steps} key="write">
            <li>
              <h3>Copy the brief</h3>
              <p>It holds all that your AI needs, in one text.</p>
              <CopyButton
                isMain={!text.trim()}
                testId="copy-brief"
                text={props.brief}
                label="Copy the brief"
              />
            </li>
            <li>
              <h3>Paste it into a new chat</h3>
              <p>
                Claude, ChatGPT, Gemini or any other, on a free plan too. Turn on its strongest
                model and web search if you have them.
              </p>
            </li>
            <li>{paste}</li>
          </ol>
        )}
        <OtherChoices {...props} />
      </div>
      <InTheBrief {...props} />
    </section>
  );
}

function AskTheApp({ apps, isReadOnly, problems }: OwnWritingProps) {
  if (apps.length === 0) {
    return (
      <div className={styles.none} key="connect">
        <h3>{isReadOnly ? 'Your app may only read' : 'No app is connected yet'}</h3>
        <p>
          {isReadOnly
            ? 'Connect it again and leave “Prepare” switched on. Then it can save the draft here by itself.'
            : 'Connect your assistant once. After that you ask, and the draft appears here with nothing to copy.'}
        </p>
        <Link href="/connect-ai">See how to connect</Link>
      </div>
    );
  }
  const words = problems.length > 0 ? ASK_TO_FIX : ASK;
  return (
    <ol className={styles.steps} key="ask">
      <li>
        <h3>Open {apps.join(' or ')} and say</h3>
        <p className={styles.say} data-testid="say">
          {words}
        </p>
        <CopyButton isMain text={words} label="Copy this" />
      </li>
      <li>
        <h3>Leave it to work</h3>
        <p>It reads the brief, writes, and puts right what our check refuses.</p>
      </li>
      <li>
        <h3>Come back here</h3>
        <p className={styles.live} role="status">
          <i aria-hidden="true" />
          This page is waiting, and shows the draft when it is in.
        </p>
      </li>
    </ol>
  );
}

const SOURCE_NAME: Record<string, string> = {
  profile: 'your profile',
  job_post: 'the job post',
};

/** What was refused in the last draft, sentence by sentence. Nothing of it is in the pitch yet. */
function Refused({
  pitchId,
  problems,
  takesFocus,
}: Pick<OwnWritingProps, 'pitchId' | 'problems'> & {
  /** They have just pasted: this is the answer to it. */
  takesFocus: boolean;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (takesFocus) title.current?.focus();
  }, [takesFocus, problems]);
  const { pending, error, run } = useRun();
  const toast = useToast();
  const { arrive } = useWorkspace();
  // About the form of the answer, there is no sentence to leave out.
  const canLeaveOut = problems.every((problem) => problem.sentence !== null);
  return (
    <div className={styles.refused} data-testid="own-refused">
      <header>
        <h2 id="own-title" ref={title} tabIndex={-1}>
          {problems.length === 1 ? 'One thing to fix' : `${problems.length} things to fix`}
        </h2>
        <p>
          {canLeaveOut
            ? `Your AI wrote the pitch, but ${problems.length === 1 ? 'this is' : 'these are'} not backed by your profile or the sources. The rest is kept here.`
            : 'We could not use the answer as it came.'}
        </p>
      </header>
      <ul>
        {problems.map(({ where, sentence, reason, nearest }, index) => (
          <li key={index}>
            {sentence ? (
              <p className={styles.sentence}>
                <span className="visually-hidden">{where}: </span>“{sentence}”
              </p>
            ) : null}
            <p>
              {sentence ? <b>{where}. </b> : null}
              {reason}
            </p>
            {nearest ? (
              <p className={styles.nearest}>
                Nearest line in {SOURCE_NAME[nearest.sourceId] ?? 'the sources'}: “{nearest.line}”
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      {canLeaveOut ? (
        <div className={styles.rest}>
          <Button
            busy={pending}
            data-testid="keep-rest"
            onClick={() =>
              run(
                () => keepTheRestAction(pitchId),
                ({ isSaved }) => {
                  if (!isSaved) return;
                  arrive();
                  toast('Your draft is in, without those sentences.');
                },
              )
            }
          >
            Keep the rest without {problems.length === 1 ? 'it' : 'them'}
          </Button>
          <span>Or have your AI put {problems.length === 1 ? 'it' : 'them'} right:</span>
        </div>
      ) : null}
      <Problem error={error} />
    </div>
  );
}

/** The ways out of waiting: what was there before, or our own writing. */
function OtherChoices({ pitchId, canRolish, hasEarlier }: OwnWritingProps) {
  const { pending, error, run } = useRun();
  if (!canRolish && !hasEarlier) return null;
  return (
    <div className={styles.other}>
      {hasEarlier ? (
        <Button
          size="sm"
          variant="quiet"
          disabled={pending}
          onClick={() => run(() => keepEarlierDraftAction(pitchId))}
        >
          Go back to the draft I had
        </Button>
      ) : null}
      {canRolish ? (
        <Button
          size="sm"
          variant="quiet"
          disabled={pending}
          onClick={() => run(() => letRolishWriteAction(pitchId))}
        >
          Let Rolish write it instead
        </Button>
      ) : null}
      <Problem error={error} />
    </div>
  );
}

/** What leaves Rolish, said before it does. */
function InTheBrief({ brief, pageCount, hasPost }: OwnWritingProps) {
  return (
    <aside className={styles.side} aria-label="What your AI sees">
      <h3>What your AI sees</h3>
      <ul>
        <li>
          <Icon name="check" size="sm" />
          Your confirmed profile, without your name
        </li>
        {hasPost ? (
          <li>
            <Icon name="check" size="sm" />
            The job post
          </li>
        ) : null}
        <li>
          <Icon name="check" size="sm" />
          {pageCount === 0
            ? 'What we know about the company'
            : `${pageCount} ${pageCount === 1 ? 'page' : 'pages'} from the company’s website`}
        </li>
        <li>
          <Icon name="check" size="sm" />
          How to write it, and how we check it
        </li>
      </ul>
      <h3>Never in it</h3>
      <ul>
        <li>
          <Icon name="lock" size="sm" />
          Your pay
        </li>
        <li>
          <Icon name="lock" size="sm" />
          Your name, email and phone number
        </li>
        <li>
          <Icon name="lock" size="sm" />
          Your messages and who you write to
        </li>
      </ul>
      <p>
        The company behind your AI gets what you share with it, on the terms you have with them.
      </p>
      <details>
        <summary>
          Read the brief
          <Icon name="down" size="sm" />
        </summary>
        <pre data-testid="brief-text">{brief}</pre>
      </details>
    </aside>
  );
}
