'use client';

import { useRef, useState } from 'react';
import { Button, Field, Icon, SelectField } from '@/components/ui';
import type { InterviewChoice } from '@/modules/notetaker';
import { LIMITS } from '../../contract';
import {
  FILE_BYTES,
  FILE_SECONDS,
  PAGE_NOTICE_TEXT,
  PAGE_NOTICE_VERSION,
  type PageSessionRequest,
} from '../../page-contract';
import { recording } from '../../recording/controller';
import { BadFile, canReadFiles, openFile, piecesOf, type FileProblem } from '../../recording/file';
import { sha256Hex } from '../../recording/sender';
import { LiveView } from './LiveView';
import { useInBrowser, useRecording } from './use-recording';
import phone from '@/components/ui/phone.module.css';
import styles from './record.module.css';
import own from './upload.module.css';

const MB = FILE_BYTES / 1024 / 1024;
const MINUTES = FILE_SECONDS / 60;
const BAD: Record<FileProblem, string> = {
  too_big: `This file is over ${MB} MB. Save it as an MP3 or M4A first, then choose it again.`,
  too_long: `This recording is over ${MINUTES} minutes. Cut it in two and send each part.`,
  no_sound: 'There is no sound in this file.',
  unreadable: 'Your browser cannot open this file. MP3, M4A, WAV and WebM work.',
  unsupported: 'This browser cannot open recordings. Use a current version of Chrome or Edge.',
};

export function UploadPage({
  interviews,
  pickedId,
  today,
}: {
  interviews: InterviewChoice[];
  pickedId: string | null;
  today: string;
}) {
  const now = useRecording();
  const isInBrowser = useInBrowser();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [who, setWho] = useState<'everyone' | 'me' | null>(null);
  const [hasTold, setTold] = useState(false);
  const [interviewId, setInterviewId] = useState(pickedId ?? '');
  const [heldOn, setHeldOn] = useState(today);
  const [isOver, setOver] = useState(false);
  const [share, setShare] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  if (now.phase !== 'none' && share === null) return <LiveView now={now} />;
  if (!isInBrowser) return <div className={styles.waiting} aria-hidden="true" />;
  const interview = interviews.find((each) => each.id === interviewId);
  const isForbidden = Boolean(interview?.isForbidden) && who === 'everyone';

  const choose = (chosen: File | undefined) => {
    if (!chosen) return;
    setProblem(chosen.size > FILE_BYTES ? BAD.too_big : null);
    setFile(chosen);
  };
  const send = async () => {
    if (!file) return setProblem('Choose a recording first.');
    if (!who) return setProblem('Say who can be heard on it.');
    if (who === 'everyone' && !hasTold) {
      return setProblem('Only send a recording that the others knew about.');
    }
    setProblem(null);
    setShare(0);
    try {
      const { seconds, samples } = await openFile(file);
      const at = new Date();
      // The day counts: "on Friday" is a different day for a recording from last week.
      const startedAt = heldOn && heldOn < today ? new Date(`${heldOn}T12:00:00+05:30`) : at;
      const request: PageSessionRequest = {
        clientSessionId: crypto.randomUUID(),
        source: 'file',
        setting: who === 'everyone' ? 'room' : 'memo',
        mode: who === 'everyone' ? 'everyone' : 'mic_only',
        interviewId: interview?.id ?? null,
        platform: 'other',
        consent: {
          noticeMode: who === 'everyone' ? 'told_participants' : 'mic_only',
          confirmedAt: at.toISOString(),
          noticeVersion: PAGE_NOTICE_VERSION,
          noticeTextSha256: await sha256Hex(new TextEncoder().encode(PAGE_NOTICE_TEXT)),
          noticeCopied: false,
          micOnlyBasis: null,
        },
        employerCheck: {
          result: isForbidden ? 'forbids' : interview ? 'no_known_rule' : 'not_checked',
          overrideConfirmedAt: isForbidden ? at.toISOString() : null,
        },
        chunkSeconds: LIMITS.chunkSeconds,
        startedAt: startedAt.toISOString(),
      };
      const failed = await recording().sendPieces(
        request,
        interview ? `${interview.roleTitle}, ${interview.companyName}` : 'Your recording',
        piecesOf(samples, setShare),
        new Date(startedAt.getTime() + seconds * 1000),
      );
      if (failed) setProblem(failed.message);
    } catch (error) {
      setProblem(BAD[error instanceof BadFile ? error.problem : 'unreadable']);
    }
    setShare(null);
  };

  if (!canReadFiles()) {
    return (
      <section className={styles.cannot}>
        <h2>This browser cannot open recordings</h2>
        <p>{BAD.unsupported}</p>
      </section>
    );
  }
  return (
    <div className={styles.before} data-single>
      <div className={styles.steps}>
        <section className={styles.step}>
          <h2>Your recording</h2>
          <button
            type="button"
            className={own.drop}
            data-over={isOver || undefined}
            onClick={() => input.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setOver(false);
              choose(event.dataTransfer.files[0]);
            }}
          >
            <Icon name={file ? 'check' : 'upload'} />
            <span>
              {file ? (
                <b>{file.name}</b>
              ) : (
                <>
                  <b className={phone.wide}>Choose a file, or drop it here</b>
                  <b className={phone.phone}>Choose a file</b>
                </>
              )}
              <span>
                {file
                  ? `${(file.size / 1024 / 1024).toFixed(1)} MB. Press to choose another`
                  : `MP3, M4A, WAV or WebM, up to ${MINUTES} minutes and ${MB} MB`}
              </span>
            </span>
          </button>
          <input
            ref={input}
            type="file"
            accept="audio/*,video/mp4,video/webm"
            className="visually-hidden"
            tabIndex={-1}
            aria-label="Recording"
            onChange={(event) => choose(event.target.files?.[0])}
          />
          <p className={styles.fine}>
            <span className={phone.wide}>It is opened on your device. </span>
            Only its sound goes to Rolish, and is deleted once it is written down, at most 72 hours
            later.
          </p>
        </section>
        <section className={styles.step}>
          <h2>Who can be heard on it?</h2>
          <div className={styles.basis}>
            <label className={styles.tick}>
              <input
                type="radio"
                name="who"
                checked={who === 'everyone'}
                onChange={() => setWho('everyone')}
              />
              <span>Other people too</span>
            </label>
            <label className={styles.tick}>
              <input type="radio" name="who" checked={who === 'me'} onChange={() => setWho('me')} />
              <span>Only me, telling what I remember</span>
            </label>
          </div>
          {who === 'everyone' ? (
            <label className={styles.tick}>
              <input
                type="checkbox"
                checked={hasTold}
                onChange={(event) => setTold(event.target.checked)}
              />
              <span>Everyone on it was told it was recorded, and nobody minded</span>
            </label>
          ) : null}
        </section>
        <section className={styles.step}>
          <h2>Which interview?</h2>
          <div className={own.two}>
            <SelectField
              name="interview"
              label="Interview"
              value={interviewId}
              onChange={(event) => setInterviewId(event.target.value)}
            >
              <option value="">None of my interviews on Rolish</option>
              {interviews.map((each) => (
                <option key={each.id} value={each.id}>
                  {each.roleTitle}, {each.companyName}
                </option>
              ))}
            </SelectField>
            <Field
              name="heldOn"
              type="date"
              label="When was it?"
              value={heldOn}
              max={today}
              onChange={(event) => setHeldOn(event.target.value)}
            />
          </div>
          {isForbidden ? (
            <p className={styles.rule}>
              {interview?.companyName} does not allow candidates to use notetakers. Send this only
              if they told you that you may.
            </p>
          ) : null}
        </section>
        <div className={styles.go} data-action-bar>
          <Button variant="primary" busy={share !== null} onClick={() => void send()}>
            Write it up
          </Button>
          {share !== null ? (
            <p role="status">
              Getting it ready, {Math.round(share * 100)} percent. Keep this page open.
              <progress className={own.bar} max={1} value={share} aria-label="Getting it ready" />
            </p>
          ) : (
            <p>Only you see the notes.</p>
          )}
          {problem ? (
            <p className={styles.problem} role="alert">
              {problem}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
