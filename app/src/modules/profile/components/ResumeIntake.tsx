'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { submitResumeTextAction } from '@/app/actions/profile';
import { reach } from '@/components/forms';
import { Button, Icon, PageHeader, TextAreaField } from '@/components/ui';
import { LIMITS } from '../types';
import { PastedSheet } from './PastedSheet';
import { SetupStep } from './SetupStep';
import styles from './intake.module.css';

const sizeOf = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** The first step: give Rolish a resume as a PDF or as pasted text, or skip to typing. */
export function ResumeIntake({
  hasProfile,
  isSetup = false,
  other,
}: {
  hasProfile: boolean;
  isSetup?: boolean;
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
  const [isPasting, setPasting] = useState(false);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  /** Check a picked file; remember it if it is usable. Returns it, or null with a message shown. */
  function choose(candidate: File | null | undefined): File | null {
    setFileError(null);
    if (!candidate) return null;
    if (candidate.type !== 'application/pdf') {
      setFile(null);
      setFileError('Upload your resume as a PDF file, or paste its text instead.');
      return null;
    }
    if (candidate.size > LIMITS.resumePdfBytes) {
      setFile(null);
      setFileError('That file is over 5 MB. Upload a smaller PDF.');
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
      router.refresh();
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
      else router.refresh();
    });
  }

  return (
    <div
      className={styles.page}
      data-over={over || undefined}
      data-pasting={isPasting || undefined}
    >
      <div className={styles.top}>
        {isSetup ? <SetupStep step={1} /> : null}
        <PageHeader
          title={hasProfile ? 'Replace your resume' : 'Start with your resume'}
          subtitle={
            hasProfile
              ? 'Your current profile stays as it is until you confirm the new one.'
              : 'We read it into a profile, and you check it before anything is used.'
          }
          back={hasProfile ? { href: '/profile', label: 'Profile' } : undefined}
        />
      </div>

      {isPasting ? (
        <div className={styles.pasted}>
          <PastedSheet text={text} />
          <TextAreaField
            label="Resume text"
            name="resumeText"
            value={text}
            onChange={(event) => setText(event.target.value)}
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
              accept="application/pdf,.pdf"
              aria-label="Resume PDF"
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
                    <span className={styles.withTouch}>Add your resume</span>
                  </>
                )}
              </b>
              <span className={styles.quiet} id="resume-file-hint">
                {file ? `PDF, ${sizeOf(file.size)}` : 'PDF only, up to 5 MB'}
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
          <Link href="/onboarding/manual" className={styles.way}>
            <Icon name="edit" />
            <span>
              <b>Fill it in myself</b>
              <small>Four short questions</small>
            </span>
          </Link>
        )}
      </div>
    </div>
  );
}
