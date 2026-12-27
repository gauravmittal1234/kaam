'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Button, Dialog, Icon } from '@/components/ui';
import styles from './intake.module.css';

/** Start from a LinkedIn data export. We never sign in to LinkedIn or read a page of it. */
export function LinkedInImport() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isOpen, setOpen] = useState(false);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setIsBusy(true);
    setError(null);
    try {
      const body = new FormData();
      for (const file of files) body.append('file', file);
      const response = await fetch('/api/profile/linkedin', { method: 'POST', body });
      if (!response.ok) {
        const answer = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(answer?.error ?? 'The upload did not work. Try again.');
        return;
      }
      router.refresh();
    } catch {
      setError('The upload did not work. Check your connection and try again.');
    } finally {
      setIsBusy(false);
      // So that the same file can be chosen again.
      if (input.current) input.current.value = '';
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept=".zip,.csv,application/zip,text/csv"
        aria-label="LinkedIn export"
        data-testid="linkedin-file"
        onChange={(event) => upload(event.target.files)}
      />
      <button
        type="button"
        className={styles.way}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Icon name="link" />
        <span>
          <b>Bring it from LinkedIn</b>
          <small>{isBusy ? 'Reading your export' : 'With your data export'}</small>
        </span>
      </button>
      {error && !isOpen ? (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
      <Dialog
        title="Bring it from LinkedIn"
        isOpen={isOpen}
        isLocked={isBusy}
        onClose={() => setOpen(false)}
        actions={
          <Button variant="primary" onClick={() => input.current?.click()} busy={isBusy}>
            {isBusy ? 'Reading' : 'Choose the export'}
          </Button>
        }
      >
        <ol className={styles.howTo}>
          <li>On LinkedIn, open Settings, then Data privacy, then Get a copy of your data.</li>
          <li>Ask for your profile, positions, education and skills.</li>
          <li>LinkedIn emails you a ZIP file. Choose it here as it is.</li>
        </ol>
        <p className={styles.hurry}>
          In a hurry? Your LinkedIn profile has Save to PDF under More. Upload that as your resume.
        </p>
        {error ? (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        ) : null}
      </Dialog>
    </>
  );
}
