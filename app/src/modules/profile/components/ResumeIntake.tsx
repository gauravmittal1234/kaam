'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { submitResumeTextAction } from '@/app/actions/profile';
import { reach } from '@/components/forms';
import { Button, Icon, PageHeader, TextAreaField } from '@/components/ui';
import { OLD_WORD, RESUME_TYPES } from '@/modules/preview/choices';
import { LIMITS } from '../types';
import { PastedSheet } from './PastedSheet';
import { SetupStep } from './SetupStep';
import { WayIn } from './WayIn';
import styles from './intake.module.css';

const sizeOf = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const isWord = (file: File) => /\.docx$/i.test(file.name);

/** What can be told before sending it. The server looks at what is in the file. */
function problemWith(file: File): string | null {
  if (/\.doc$/i.test(file.name)) return OLD_WORD;
  const isKnown = RESUME_TYPES.split(',').some((each) =>
    each.startsWith('.') ? file.name.toLowerCase().endsWith(each) : file.type === each,
  );
  // A phone may hand over a file with no type at all.
  if (!isKnown && file.type)
    return 'Add your resume as a PDF or a Word file (.docx), or paste the text.';
  if (file.size > LIMITS.resumeFileBytes)
    return 'That file is over 5 MB. Add a smaller one, or paste the text.';
  return null;
}

/** The first step: give Rolish a resume as a file or as pasted text, or skip to typing. */
export function ResumeIntake({
  hasProfile,
  isSetup = false,
  startWith = 'file',
  isInstead = false,
  other,
}: {
  hasProfile: boolean;
  isSetup?: boolean;
  startWith?: 'file' | 'paste';
  /** Another one did not work: the way back leads to it. */
  isInstead?: boolean;
  /** Another way in, beside the main one. */
  other?: ReactNode;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [text, setText] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [textError, setTextError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sending, startPaste] = useTransition();
  const [isPasting, setPasting] = useState(startWith === 'paste');
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  /** Check a picked file; remember it if it is usable. Returns it, or null with a message shown. */
  function choose(candidate: File | null | undefined): File | null {
    setFileError(null);
    if (!candidate) return null;
    const problem = problemWith(candidate);
    if (problem) {
      setFile(null);
      setFileError(problem);
      return null;
    }
    setFile(candidate);
    return candidate;
  }

  // A file picked before the page finished loading is only on the input itself.
  useEffect(() => {
    const picked = input.current?.files?.[0];
    if (picked) choose(picked);
  }, []);

  // The whole page takes the file, not only the box that says so.
  useEffect(() => {
    const isFile = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
    const move = (event: DragEvent) => {
      if (!isFile(event)) return;
      event.preventDefault();
      setOver(true);
    };
    const leave = (event: DragEvent) => {
      if (!event.relatedTarget) setOver(false);
    };
    const land = (event: DragEvent) => {
      if (!isFile(event)) return;
      event.preventDefault();
      setOver(false);
      setPasting(false);
      choose(event.dataTransfer?.files[0]);
    };
    window.addEventListener('dragover', move);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', land);
    return () => {
      window.removeEventListener('dragover', move);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', land);
    };
  }, []);

  /** On to the reading. The address is the plain one again: "way" was about this page only. */
  function done() {
    if (window.location.search) router.replace('/onboarding');
    router.refresh();
  }

  async function upload() {
    if (!file) return;
    setUploading(true);
    setFileError(null);
    try {
      const body = new FormData();
      body.set('file', file);
      const response = await fetch('/api/profile/resume', { method: 'POST', body });
      if (!response.ok) {
        const answer = (await response.json().catch(() => null)) as { error?: string } | null;
        setFileError(answer?.error ?? 'The upload did not work. Try again.');
        return;
      }
      done();
    } catch {
      setFileError('The upload did not work. Check your connection and try again.');
    } finally {
      setUploading(false);
    }
  }

  function paste() {
    setTextError(null);
    if (text.trim().length < LIMITS.resumeTextMinChars) {
      setTextError('That is too short to be a resume. Paste the whole thing.');
      return;
    }
    startPaste(async () => {
      const result = await reach(() => submitResumeTextAction(text));
      if (!result.ok) setTextError(result.error);
      else done();
    });
  }

  return (
    <div
      className={styles.page}
      data-over={over || undefined}
      data-pasting={isPasting || undefined}
    >
      <div className={styles.top}>
        {isSetup ? <SetupStep step="resume" part={0.25} /> : null}
        <PageHeader
          title={
            isInstead
              ? 'Try your resume another way'
              : hasProfile
                ? 'Replace your resume'
                : 'Add your resume'
          }
          subtitle={
            hasProfile
              ? 'Your current profile stays as it is until you confirm the new one.'
              : 'We read it into a profile, and you check it before anything is used.'
          }
          back={
            isInstead
              ? { href: '/onboarding', label: 'What went wrong' }
              : hasProfile
                ? { href: '/profile', label: 'Profile' }
                : undefined
          }
        />
      </div>

      {isPasting ? (
        <div className={styles.pasted}>
          <PastedSheet text={text} />
          <TextAreaField
            label="Resume text"
            name="resumeText"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              // It was about the words that stood here before.
              setTextError(null);
            }}
            placeholder="Paste the whole resume here. The layout does not matter."
            rows={16}
            maxLength={LIMITS.resumeTextMaxChars}
            error={textError}
            data-autofocus
          />
          <div className={styles.pasteFoot}>
            <p role="status">
              {words > 0
                ? `${words.toLocaleString('en-IN')} ${words === 1 ? 'word' : 'words'}`
                : ''}
            </p>
            <Button variant="ghost" disabled={sending} onClick={() => setPasting(false)}>
              Use a file instead
            </Button>
            <Button variant="primary" onClick={paste} busy={sending}>
              {sending ? 'Sending' : 'Read this text'}
            </Button>
          </div>
        </div>
      ) : (
        <div className={styles.upload}>
          <label className={styles.drop} data-chosen={file ? '' : undefined}>
            <input
              ref={input}
              className="visually-hidden"
              type="file"
              name="file"
              accept={RESUME_TYPES}
              aria-label="Resume file"
              aria-describedby={fileError ? 'resume-file-error' : 'resume-file-hint'}
              onChange={(event) => choose(event.target.files?.[0])}
            />
            <span key={file?.name ?? ''} className={styles.landed} aria-hidden="true">
              {file ? <Icon name="check" /> : <Icon name="upload" />}
            </span>
            <span className={styles.words}>
              <b>
                {file ? (
                  file.name
                ) : (
                  <>
                    <span className={styles.withMouse}>
                      {over ? 'Let go to add it' : 'Drop your resume anywhere here'}
                    </span>
                    <span className={styles.withTouch}>Your resume file</span>
                  </>
                )}
              </b>
              <span className={styles.quiet} id="resume-file-hint">
                {file
                  ? `${isWord(file) ? 'Word' : 'PDF'}, ${sizeOf(file.size)}`
                  : 'PDF or Word (.docx), up to 5 MB'}
              </span>
            </span>
            <span className={styles.browse}>{file ? 'Choose another' : 'Choose a file'}</span>
          </label>
          {fileError ? (
            <p id="resume-file-error" role="alert" className={styles.error}>
              {fileError}
            </p>
          ) : null}
          {/* One thing to press at a time: a file first, and then this. */}
          {file ? (
            <Button variant="primary" block onClick={upload} busy={uploading}>
              {uploading ? 'Uploading' : 'Read my resume'}
            </Button>
          ) : null}
        </div>
      )}

      <div className={styles.others} role="group" aria-label="Other ways to start">
        {isPasting ? null : (
          <button type="button" className={styles.way} onClick={() => setPasting(true)}>
            <Icon name="copy" />
            <span>
              <b>Paste the text instead</b>
              <small>From any document</small>
            </span>
          </button>
        )}
        {other}
        {hasProfile ? null : (
          <WayIn
            href="/onboarding/manual"
            icon="edit"
            title="Fill it in myself"
            about="Four short questions"
          />
        )}
      </div>
    </div>
  );
}
