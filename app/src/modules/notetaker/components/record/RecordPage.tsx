'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Button, Icon, SelectField, type IconName } from '@/components/ui';
import type { InterviewChoice } from '@/modules/notetaker';
import {
  PAGE_NOTICE_TEXT,
  PAGE_NOTICE_VERSION,
  type PageSessionRequest,
} from '../../page-contract';
import { recording } from '../../recording/controller';
import { canRecord, canShareSound } from '../../recording/engine';
import { sha256Hex } from '../../recording/sender';
import { LIMITS } from '../../contract';
import { BrokenNote, LiveView } from './LiveView';
import { openStreams, problemOf } from './open-streams';
import { PROBLEM, useInBrowser, useRecording } from './use-recording';
import phone from '@/components/ui/phone.module.css';
import styles from './record.module.css';

type Place = 'tab' | 'app' | 'room' | 'voice' | 'memo';

const PLACES: { id: Place; icon: IconName; title: string; about: string; needsSharing: boolean }[] =
  [
    {
      id: 'tab',
      icon: 'link',
      title: 'In a browser tab',
      about: 'Meet, Zoom or Teams, opened in Chrome or Edge',
      needsSharing: true,
    },
    {
      id: 'app',
      icon: 'briefcase',
      title: 'In an app on this computer',
      about: 'The Zoom or Teams app',
      needsSharing: true,
    },
    {
      id: 'room',
      icon: 'people',
      title: 'In person or on the phone',
      about: 'One microphone hears everybody. Put a phone call on speaker',
      needsSharing: false,
    },
    {
      id: 'voice',
      icon: 'mic',
      title: 'Only my own voice',
      about: 'Your answers, without what they say',
      needsSharing: false,
    },
  ];

const systemOf = (): 'windows' | 'mac' | 'chromeos' | 'linux' => {
  const { userAgentData, userAgent } = navigator as Navigator & {
    userAgentData?: { platform: string };
  };
  const name = `${userAgentData?.platform ?? ''} ${userAgent}`;
  return /Windows/i.test(name)
    ? 'windows'
    : /CrOS|Chrome OS|Chromium OS/i.test(name)
      ? 'chromeos'
      : /Mac/i.test(name)
        ? 'mac'
        : 'linux';
};

const APP_SOUND: Record<ReturnType<typeof systemOf>, string> = {
  windows: 'On Windows, Chrome and Edge can pass on the sound of the whole computer.',
  chromeos: 'On a Chromebook, Chrome can pass on the sound of the whole computer.',
  mac: 'On a Mac this works only with a recent macOS and a recent Chrome. If the window shows no switch for sound, join the call in a browser tab instead.',
  linux:
    'On Linux, browsers pass on the sound of a tab only. Join the call in a browser tab instead.',
};

/** What the browser's own window will look like, so that the switch for sound is not missed. */
function ShareWindow({ isApp }: { isApp: boolean }) {
  return (
    <figure className={styles.share}>
      <div className={styles.shareWindow} aria-hidden="true">
        <p>Choose what to share</p>
        <div className={styles.shareTabs}>
          <span data-on={!isApp || undefined}>Tab</span>
          <span>Window</span>
          <span data-on={isApp || undefined}>Entire screen</span>
        </div>
        {isApp ? (
          <div className={styles.shareScreen}>
            <i />
          </div>
        ) : (
          <ul>
            <li>Inbox</li>
            <li data-on>Your interview call</li>
            <li>Calendar</li>
          </ul>
        )}
        <div className={styles.shareSound}>
          <span>{isApp ? 'Also share system audio' : 'Also share tab audio'}</span>
          <i />
        </div>
      </div>
      <figcaption>
        <ol>
          <li>{isApp ? 'Pick “Entire screen”.' : 'Pick the tab your call is in.'}</li>
          <li>Leave the switch for sound on.</li>
          <li>Press Share, then allow the microphone.</li>
        </ol>
        <p>
          The browser cannot share sound without a picture, so it asks for both. Rolish stops the
          picture at once. It is never looked at, kept or sent.
        </p>
      </figcaption>
    </figure>
  );
}

const Step = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={styles.step}>
    <h2>{title}</h2>
    {children}
  </section>
);

export function RecordPage({
  interviews,
  pickedId,
  isMemo,
}: {
  interviews: InterviewChoice[];
  pickedId: string | null;
  /** Speaking what they remember, after the interview. */
  isMemo: boolean;
}) {
  const now = useRecording();
  const isInBrowser = useInBrowser();
  if (now.phase !== 'none') return <LiveView now={now} />;
  if (!isInBrowser) return <div className={styles.waiting} aria-hidden="true" />;
  return (
    <>
      <BrokenNote now={now} isCard />
      <Before key={String(isMemo)} interviews={interviews} pickedId={pickedId} isMemo={isMemo} />
    </>
  );
}

function Before({
  interviews,
  pickedId,
  isMemo,
}: {
  interviews: InterviewChoice[];
  pickedId: string | null;
  isMemo: boolean;
}) {
  const [canShare] = useState(canShareSound);
  const [system] = useState(systemOf);
  const places = PLACES.filter((each) => canShare || !each.needsSharing);
  const [place, setPlace] = useState<Place>(isMemo ? 'memo' : canShare ? 'tab' : 'room');
  const [interviewId, setInterviewId] = useState(pickedId ?? '');
  const [hasTold, setTold] = useState(false);
  const [basis, setBasis] = useState<'headphones' | 'told_participants' | null>(null);
  const [isAllowed, setAllowed] = useState(false);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const [missing, setMissing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);

  const interview = interviews.find((each) => each.id === interviewId);
  const isForbidden = Boolean(interview?.isForbidden) && place !== 'memo';
  const needsTelling = place === 'tab' || place === 'app' || place === 'room';
  const isReady =
    (place === 'memo' || (place === 'voice' ? basis !== null : hasTold)) &&
    (!isForbidden || isAllowed);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(PAGE_NOTICE_TEXT);
      setCopied('yes');
    } catch {
      setCopied('no');
    }
  };
  const start = async () => {
    if (!isReady) return setMissing(true);
    setBusy(true);
    setProblem(null);
    const setting = place === 'room' ? 'room' : place === 'memo' ? 'memo' : 'call';
    const mode = needsTelling ? 'everyone' : 'mic_only';
    try {
      // First, while the click is fresh.
      const streams = await openStreams({ setting, mode });
      const at = new Date().toISOString();
      const request: PageSessionRequest = {
        clientSessionId: crypto.randomUUID(),
        source: 'page',
        setting,
        mode,
        interviewId: interview?.id ?? null,
        platform: 'other',
        consent: {
          noticeMode: needsTelling ? 'told_participants' : 'mic_only',
          confirmedAt: at,
          noticeVersion: PAGE_NOTICE_VERSION,
          noticeTextSha256: await sha256Hex(new TextEncoder().encode(PAGE_NOTICE_TEXT)),
          noticeCopied: copied === 'yes',
          micOnlyBasis: place === 'voice' ? basis : null,
        },
        employerCheck: {
          result: isForbidden ? 'forbids' : interview ? 'no_known_rule' : 'not_checked',
          overrideConfirmedAt: isForbidden ? at : null,
        },
        chunkSeconds: LIMITS.chunkSeconds,
        startedAt: at,
      };
      const title = interview
        ? `${interview.roleTitle}, ${interview.companyName}`
        : place === 'memo'
          ? 'What you remember'
          : 'Interview';
      const failed = await recording().start({ request, title, streams });
      if (failed) {
        setProblem(
          failed === 'elsewhere'
            ? 'Another tab of this browser is recording. Finish that one first.'
            : failed.message,
        );
      }
    } catch (error) {
      setProblem(PROBLEM[problemOf(error)]);
    }
    setBusy(false);
  };

  if (!canRecord()) {
    return (
      <section className={styles.cannot}>
        <h2>This browser cannot record</h2>
        <p>{PROBLEM.unsupported} You can still write down what you remember.</p>
        <Link href="/notetaker/write">Write it down</Link>
      </section>
    );
  }
  return (
    <div className={styles.before} data-single={place === 'memo' || undefined}>
      <div className={styles.steps}>
        {place === 'memo' ? (
          <Step title="Say it as you would tell a friend">
            <p className={styles.lead}>
              <span className={phone.wide}>
                The questions, your answers, what they said about the job and what happens next. A
                few minutes are enough, in English, Hindi or both. Rolish sorts it into notes.
              </span>
              <span className={phone.phone}>
                What they asked, what you said, what comes next. Only your voice is recorded.
              </span>
            </p>
          </Step>
        ) : (
          <Step title="Where is the interview?">
            <div className={styles.places} role="radiogroup" aria-label="Where is the interview?">
              {places.map((each) => (
                <label key={each.id} data-on={place === each.id || undefined}>
                  <input
                    type="radio"
                    name="place"
                    checked={place === each.id}
                    onChange={() => {
                      setPlace(each.id);
                      setMissing(false);
                      setProblem(null);
                    }}
                  />
                  <Icon name={each.icon} />
                  <span>
                    <b>{each.title}</b>
                    <span className={phone.wide}>{each.about}</span>
                    {each.id === 'room' ? (
                      <span className={phone.phone}>Put a phone call on speaker</span>
                    ) : null}
                  </span>
                </label>
              ))}
            </div>
            {canShare ? null : (
              <p className={styles.fine}>
                <span className={phone.wide}>
                  For a call on Meet, Zoom or Teams, open Rolish in Chrome or Edge on a computer.
                  Only those pass the call’s sound on.
                </span>
                <span className={phone.phone}>Meet, Zoom or Teams: use a computer.</span>
              </p>
            )}
            {place === 'app' ? <p className={styles.tip}>{APP_SOUND[system]}</p> : null}
          </Step>
        )}

        <Step title="Which interview?">
          <SelectField
            name="interview"
            label="Interview"
            hideLabel
            value={interviewId}
            onChange={(event) => {
              setInterviewId(event.target.value);
              setAllowed(false);
            }}
          >
            <option value="">None of my interviews on Rolish</option>
            {interviews.map((each) => (
              <option key={each.id} value={each.id}>
                {each.roleTitle}, {each.companyName}
              </option>
            ))}
          </SelectField>
          {isForbidden ? (
            <div className={styles.rule}>
              <p>
                <b>{interview?.companyName} does not allow candidates to use notetakers.</b> Keep to
                their rule. Writing your own notes afterwards is fine.
              </p>
              <label className={styles.tick}>
                <input
                  type="checkbox"
                  checked={isAllowed}
                  onChange={(event) => setAllowed(event.target.checked)}
                />
                <span>They have told me I may record this one</span>
              </label>
            </div>
          ) : null}
        </Step>

        {needsTelling ? (
          <Step title="Tell them first">
            <blockquote className={styles.words}>
              <p>{PAGE_NOTICE_TEXT}</p>
              <Button size="sm" onClick={() => void copy()}>
                {copied === 'yes' ? 'Copied' : 'Copy'}
              </Button>
            </blockquote>
            <p className={styles.fine} role="status">
              {copied === 'no'
                ? 'Your browser did not allow copying. Select the words instead.'
                : place === 'room'
                  ? 'Say it at the start. If anyone says no, do not record.'
                  : 'Say it, or paste it into the call’s chat. If anyone says no, do not record.'}
            </p>
            <label className={styles.tick} data-missing={(missing && !hasTold) || undefined}>
              <input
                type="checkbox"
                checked={hasTold}
                onChange={(event) => setTold(event.target.checked)}
              />
              <span>I have told everyone, and nobody minds</span>
            </label>
          </Step>
        ) : null}

        {place === 'voice' ? (
          <Step title="Keep the others out of it">
            <div className={styles.basis} data-missing={(missing && !basis) || undefined}>
              <label className={styles.tick}>
                <input
                  type="radio"
                  name="basis"
                  checked={basis === 'headphones'}
                  onChange={() => setBasis('headphones')}
                />
                <span>I am wearing headphones, so my microphone hears only me</span>
              </label>
              <label className={styles.tick}>
                <input
                  type="radio"
                  name="basis"
                  checked={basis === 'told_participants'}
                  onChange={() => setBasis('told_participants')}
                />
                <span>No headphones, and I have told the others that I record</span>
              </label>
            </div>
          </Step>
        ) : null}

        <div className={styles.go} data-action-bar>
          <Button variant="primary" busy={isBusy} onClick={() => void start()}>
            {place === 'memo' ? 'Start speaking' : 'Start recording'}
          </Button>
          <p>
            Sound is deleted as soon as it is written down, and never kept past 72 hours. Only you
            see the notes.
          </p>
          {missing && !isReady ? (
            <p className={styles.problem} role="alert">
              {isForbidden && !isAllowed
                ? 'This employer does not allow notetakers. Record only if they told you that you may.'
                : place === 'voice'
                  ? 'Choose how the others are kept out of it.'
                  : 'Tell the others first, then tick the box.'}
            </p>
          ) : null}
          {problem ? (
            <p className={styles.problem} role="alert" data-testid="record-problem">
              {problem}
            </p>
          ) : null}
        </div>
      </div>
      {place === 'tab' || place === 'app' ? (
        <aside className={styles.side}>
          <h2>Your browser will ask you this</h2>
          <ShareWindow isApp={place === 'app'} />
        </aside>
      ) : place === 'memo' ? null : (
        <aside className={styles.side}>
          <h2>{place === 'room' ? 'To hear everybody well' : 'What you get'}</h2>
          <ul className={styles.hints}>
            {place === 'room' ? (
              <>
                <li>Lay the phone or laptop between you, not in a bag or under paper.</li>
                <li>
                  Keep this page in front. The screen stays awake. Another app or a call on this
                  phone can stop the recording.
                </li>
                <li>
                  One microphone cannot tell voices apart. Afterwards you say who spoke, with one
                  tap a line.
                </li>
              </>
            ) : (
              <>
                <li>Your answers word for word, and what you promised.</li>
                <li>Not what they asked or said about the job. Add that yourself afterwards.</li>
              </>
            )}
          </ul>
        </aside>
      )}
    </div>
  );
}
