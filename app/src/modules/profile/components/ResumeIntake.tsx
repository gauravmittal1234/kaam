'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type DragEvent, type ReactNode } from 'react';
import { submitResumeTextAction } from '@/app/actions/profile';
import {
  Art,
  Button,
  Card,
  CardBody,
  CardHeader,
  Frame,
  Icon,
  PageHeader,
  TextAreaField,
} from '@/components/ui';
import { LIMITS } from '../types';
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
  const [pasting, startPaste] = useTransition();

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

  function drop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setOver(false);
    choose(event.dataTransfer.files[0]);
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
      const result = await submitResumeTextAction(text);
      if (!result.ok) setTextError(result.error);
      else router.refresh();
    });
  }

  return (
    <Frame
      kind="rail"
      right={
        <>
          <Card>
            <CardHeader title="What happens next" />
            <CardBody>
              <ol className={styles.next}>
                <li>We read your resume into a profile. This takes about a minute.</li>
                <li>You check every line, and change what is wrong.</li>
                <li>You say what you want, and see the jobs that fit.</li>
              </ol>
            </CardBody>
          </Card>
          {other}
        </>
      }
    >
      <div className={styles.top}>
        {isSetup ? <SetupStep step={1} /> : null}
        <PageHeader
          title={hasProfile ? 'Replace your resume' : 'Start with your resume'}
          subtitle={
            hasProfile
              ? 'Your current profile stays as it is until you confirm the new one.'
              : 'We read it into a profile. You check every line before anything is used.'
          }
          back={hasProfile ? { href: '/profile', label: 'Profile' } : undefined}
        />
      </div>
      <Card>
        <div className={styles.upload}>
          <label
            className={styles.drop}
            data-over={over || undefined}
            data-chosen={file ? '' : undefined}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={drop}
          >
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
            {file ? (
              <span className={styles.dropIcon}>
                <Icon name="file" />
              </span>
            ) : (
              <span className={styles.dropArt}>
                <Art name="resume" />
              </span>
            )}
            <b>
              {file ? (
                file.name
              ) : (
                <>
                  <span className={styles.withMouse}>Drop your resume here</span>
                  <span className={styles.withTouch}>Add your resume</span>
                </>
              )}
            </b>
            <span className={styles.quiet} id="resume-file-hint">
              {file ? `PDF, ${sizeOf(file.size)}` : 'PDF only, up to 5 MB'}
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
            <Button variant="primary" block onClick={upload} busy={uploading} disabled={pasting}>
              {uploading ? 'Uploading' : 'Read my resume'}
            </Button>
          ) : null}
        </div>
        <details className={styles.paste}>
          <summary>Paste the text instead</summary>
          <div>
            <TextAreaField
              label="Resume text"
              name="resumeText"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Paste the whole resume here."
              rows={8}
              maxLength={LIMITS.resumeTextMaxChars}
              error={textError}
            />
            <Button onClick={paste} busy={pasting} disabled={uploading}>
              {pasting ? 'Sending' : 'Read this text'}
            </Button>
          </div>
        </details>
      </Card>
      <p className={styles.manual}>
        No resume? <Link href="/onboarding/manual">Fill it in myself</Link>
      </p>
    </Frame>
  );
}
