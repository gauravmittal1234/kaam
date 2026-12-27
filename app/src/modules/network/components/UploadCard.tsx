'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { Button, Icon } from '@/components/ui';
import type { ImportFormat } from '../constants';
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

/** How to get the file from LinkedIn, in LinkedIn's own settings. Rolish takes no part in it. */
export function ExportGuide() {
  return (
    <>
      <ol className={styles.steps} data-testid="export-guide">
        <li>
          On a computer, open LinkedIn’s <strong>Settings &amp; Privacy</strong>, then{' '}
          <strong>Data privacy</strong>, then <strong>Download my data</strong>.
        </li>
        <li>
          Choose the first option,{' '}
          <strong>Download larger data archive, including connections</strong>, and press{' '}
          <strong>Request archive</strong>. Connections are not in the list under “Want something in
          particular?”.
        </li>
        <li>
          LinkedIn emails you a link. It can take up to two days, and the link works for 72 hours.
          Download the zip file and open it.
        </li>
        <li>
          Upload only the file called <strong>Connections.csv</strong> here. The rest of the archive
          is private to you; Rolish does not need it.
        </li>
      </ol>
      <p className={styles.small}>
        Since 20 December 2026 LinkedIn’s file has only names, profile addresses and the dates you
        connected. You add companies here, for one person or many at once. If you kept a file from
        before that date, upload it: it still says where people worked.
      </p>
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
    </>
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
      router.refresh();
    } catch {
      setError('The upload did not work. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.drop}>
      <label htmlFor="connections-file" className={styles.small}>
        Your Connections.csv file (up to 5 MB)
      </label>
      <input
        ref={input}
        id="connections-file"
        type="file"
        accept=".csv,text/csv"
        data-testid="connections-file"
      />
      <Button variant="primary" onClick={upload} busy={busy} data-testid="upload-connections">
        <Icon name="upload" size="sm" />
        {hasConnections ? 'Upload a newer file' : 'Upload connections'}
      </Button>
      {hasConnections ? (
        <p className={styles.small}>
          Upload the whole file. People already here are updated, not added twice. People who are
          not in the new file are marked “no longer in your export”, not removed.
        </p>
      ) : null}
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
    </div>
  );
}
