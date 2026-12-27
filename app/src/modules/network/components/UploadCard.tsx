'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { Button, Icon } from '@/components/ui';
import { MAX_CONNECTIONS_FILE_BYTES, type ImportFormat } from '../constants';
import styles from './network.module.css';

interface Summary {
  format: ImportFormat;
  total: number;
  added: number;
  updated: number;
  missing: number;
  skipped: number;
}

const people = (n: number) => `${n.toLocaleString('en-IN')} ${n === 1 ? 'person' : 'people'}`;

/**
 * How to get the file from LinkedIn, in LinkedIn's own settings. Rolish takes no part in it.
 * `children` is the last step: the place to put the file.
 */
export function ExportGuide({ children }: { children?: ReactNode }) {
  return (
    <ol className={styles.steps} data-testid="export-guide">
      <li>
        <div>
          <h3>Ask LinkedIn for your data</h3>
          <p>
            On a computer, open <strong>Settings &amp; Privacy</strong>,{' '}
            <strong>Data privacy</strong>, then <strong>Download my data</strong>. Choose the first
            option, <strong>Download larger data archive, including connections</strong>, and press{' '}
            <strong>Request archive</strong>.
          </p>
        </div>
      </li>
      <li>
        <div>
          <h3>Wait for LinkedIn’s email</h3>
          <p>
            It can take up to two days, and its link works for 72 hours. Download the zip file and
            open it.
          </p>
        </div>
      </li>
      <li>
        <div>
          <h3>
            Bring only the file called <span className={styles.file}>Connections.csv</span> here
          </h3>
          <p>The rest of the archive is private to you. Rolish does not need it.</p>
          {children}
        </div>
      </li>
    </ol>
  );
}

/** What is not in LinkedIn's file any more, said before someone waits two days for it. */
export function FileNote() {
  return (
    <p className={styles.small}>
      Since 20 December 2026 LinkedIn’s file has only names, profile addresses and the dates you
      connected. You add companies here, for one person or many at once. If you kept a file from
      before that date, upload it: it still says where people worked.
    </p>
  );
}

/** What Rolish does and does not do with other people's details. */
export function Promises() {
  return (
    <ul className={styles.promises}>
      <li>
        <Icon name="check" size="sm" />
        <span>Rolish never signs in to LinkedIn, and never reads or messages anyone there.</span>
      </li>
      <li>
        <Icon name="check" size="sm" />
        <span>
          The file is read once and not kept. Email addresses in it are dropped, not stored.
        </span>
      </li>
      <li>
        <Icon name="check" size="sm" />
        <span>Only you can see your connections. Hiring teams and other candidates cannot.</span>
      </li>
    </ul>
  );
}

const UploadResult = createContext<{
  summary: Summary | null;
  setSummary: (summary: Summary | null) => void;
} | null>(null);

/**
 * Keeps the last upload's result. A first upload changes the whole page from "nothing
 * here yet" to the list, with a new upload form in it, so the form cannot keep it itself.
 */
export function UploadResultProvider({ children }: { children: ReactNode }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  return <UploadResult value={{ summary, setSummary }}>{children}</UploadResult>;
}

/** Choose the Connections file and send it. The answer is counts only. */
export function UploadForm({ hasConnections }: { hasConnections: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result = useContext(UploadResult);
  if (!result) throw new Error('UploadForm needs an UploadResultProvider around it.');
  const { setSummary } = result;
  // With nothing here, an earlier upload's result is about people who were since deleted.
  const summary = hasConnections ? result.summary : null;

  const upload = async () => {
    const file = input.current?.files?.[0];
    setSummary(null);
    if (!file) {
      setError('Choose your Connections.csv file first.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const form = new FormData();
      form.set('file', file);
      const response = await fetch('/api/network/connections', { method: 'POST', body: form });
      const answer = (await response.json()) as { summary?: Summary; error?: string };
      if (!response.ok || !answer.summary) {
        setError(answer.error ?? 'The upload did not work. Try again.');
        return;
      }
      setSummary(answer.summary);
      if (input.current) input.current.value = '';
      setChosen(null);
      router.refresh();
    } catch {
      setError('The upload did not work. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.upload}>
      {/* The file control covers the whole box, so a file can be dropped anywhere on it. */}
      <div className={styles.drop} data-chosen={chosen ? '' : undefined}>
        <input
          ref={input}
          id="connections-file"
          type="file"
          accept=".csv,text/csv"
          data-testid="connections-file"
          onChange={(event) => {
            setChosen(event.target.files?.[0]?.name ?? null);
            setError(null);
          }}
        />
        <span className={styles.dropIcon}>
          <Icon name={chosen ? 'file' : 'upload'} />
        </span>
        <label htmlFor="connections-file">
          {chosen ?? 'Drop Connections.csv here, or choose it'}
        </label>
        <span className={styles.small}>
          {chosen
            ? 'Choose again to change it'
            : `Up to ${MAX_CONNECTIONS_FILE_BYTES / 1024 / 1024} MB`}
        </span>
      </div>
      <Button
        variant={hasConnections && !chosen ? 'outline' : 'primary'}
        onClick={upload}
        busy={busy}
        data-testid="upload-connections"
      >
        {hasConnections ? 'Upload a newer file' : 'Upload connections'}
      </Button>
      <p role="alert" className={styles.formError} hidden={!error}>
        {error}
      </p>
      <p role="status" className={styles.small} hidden={!summary} data-testid="upload-summary">
        {summary
          ? `Read ${people(summary.total)}: ${summary.added.toLocaleString('en-IN')} new, ${summary.updated.toLocaleString('en-IN')} already here.` +
            (summary.missing > 0
              ? ` ${people(summary.missing)} here ${summary.missing === 1 ? 'is' : 'are'} not in this file.`
              : '') +
            (summary.skipped > 0
              ? ` ${summary.skipped.toLocaleString('en-IN')} rows had no name or were repeats and were left out.`
              : '')
          : ''}
      </p>
      {hasConnections ? (
        <p className={styles.small}>
          Upload the whole file. People already here are updated, not added twice. People who are
          not in the new file are marked, not removed.
        </p>
      ) : null}
    </div>
  );
}
