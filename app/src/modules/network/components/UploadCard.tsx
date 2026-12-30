'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { Button, ButtonLink, Card, Icon } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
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

/** How to get the file from LinkedIn, in LinkedIn's own settings. Rolish takes no part in it. */
export function ExportGuide() {
  return (
    <ol className={styles.steps} data-testid="export-guide">
      <li>
        <h3>Ask LinkedIn for your data</h3>
        <p>
          On a computer: <strong>Settings &amp; Privacy</strong>, <strong>Data privacy</strong>,{' '}
          <strong>Download my data</strong>. Choose{' '}
          <strong>Download larger data archive, including connections</strong>.
        </p>
      </li>
      <li>
        <h3>Wait for their email</h3>
        <p>Up to two days. The link in it works for 72 hours: download the zip and open it.</p>
      </li>
      <li>
        <h3>
          Bring only <span className={styles.file}>Connections.csv</span>
        </h3>
        <p>The rest of the archive is private to you. Rolish does not need it.</p>
      </li>
    </ol>
  );
}

/** LinkedIn's own page for asking for the file. It opens there: Rolish sees nothing of it. */
const LINKEDIN_DATA = 'https://www.linkedin.com/mypreferences/d/download-my-data';

/** The one thing to do first, on LinkedIn. What comes after is said in a line. */
export function FirstStep() {
  return (
    <div className={styles.firstStep} data-testid="export-guide">
      <p>
        On a computer, choose <strong>Download larger data archive, including connections</strong>.
        <span className={phone.wide}> They email you a link in up to two days.</span>
      </p>
      <ButtonLink
        href={LINKEDIN_DATA}
        variant="outline"
        target="_blank"
        rel="noopener noreferrer"
        prefetch={false}
      >
        Ask LinkedIn for the file
        <Icon name="external" size="sm" />
      </ButtonLink>
    </div>
  );
}

/** The same first step as one row, for somebody who has people here already. */
export function BringRow() {
  return (
    <Card className={styles.bringRow} data-edge data-testid="export-guide">
      <div>
        <h2>Bring everyone from LinkedIn</h2>
        <p className={phone.wide}>
          On a computer, choose <strong>Download larger data archive, including connections</strong>
          . They email you a link in up to two days.
        </p>
      </div>
      <ButtonLink
        href={LINKEDIN_DATA}
        variant="outline"
        target="_blank"
        rel="noopener noreferrer"
        prefetch={false}
      >
        <span className={phone.wide}>Ask LinkedIn for the file</span>
        <span className={phone.phone}>Ask LinkedIn</span>
        <Icon name="external" size="sm" />
      </ButtonLink>
    </Card>
  );
}

/** What is not in LinkedIn's file any more, said before someone waits two days for it. */
export function FileNote() {
  return (
    <p className={styles.small}>
      Since 20 December 2026 LinkedIn’s file has only names, profile addresses and the dates you
      connected. You add companies here, for one person or many at once. A file you kept from before
      that date still says where people worked: upload that one if you have it.
    </p>
  );
}

/** What Rolish does and does not do with other people's details. */
export function Promises() {
  return (
    <ul className={styles.promises}>
      <li>
        <Icon name="lock" size="sm" />
        <span>Only you can see your connections. Hiring teams and other candidates cannot.</span>
      </li>
      <li>
        <Icon name="shield" size="sm" />
        <span>Rolish never signs in to LinkedIn, and never reads or messages anyone there.</span>
      </li>
      <li>
        <Icon name="trash" size="sm" />
        <span>
          The file is read once and not kept. Email addresses in it are dropped, not stored.
        </span>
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

const words = (summary: Summary) =>
  [
    `Read ${people(summary.total)}: ${summary.added.toLocaleString('en-IN')} new, ${summary.updated.toLocaleString('en-IN')} already here.`,
    summary.missing > 0
      ? `${people(summary.missing)} here ${summary.missing === 1 ? 'is' : 'are'} not in this file.`
      : '',
    summary.skipped > 0
      ? `${summary.skipped.toLocaleString('en-IN')} rows had no name or were repeats and were left out.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');

/** What the last upload did, on the page it changed. */
export function UploadSummary() {
  const summary = useContext(UploadResult)?.summary;
  if (!summary) return null;
  return (
    <p role="status" className={styles.summary} data-testid="upload-summary">
      <Icon name="check" size="sm" />
      {words(summary)}
    </p>
  );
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
          {chosen ?? (
            <>
              <span className={phone.wide}>Drop Connections.csv here, or choose it</span>
              <span className={phone.phone}>Choose Connections.csv</span>
            </>
          )}
        </label>
        <span className={styles.small}>
          {chosen
            ? 'Choose again to change it'
            : `Up to ${MAX_CONNECTIONS_FILE_BYTES / 1024 / 1024} MB`}
        </span>
      </div>
      <Button
        variant={chosen ? 'primary' : 'outline'}
        onClick={upload}
        busy={busy}
        data-testid="upload-connections"
      >
        {hasConnections ? 'Upload a newer file' : 'Upload connections'}
      </Button>
      <p role="alert" className={styles.formError} hidden={!error}>
        {error}
      </p>
      {summary ? (
        <p role="status" className={styles.small}>
          {words(summary)}
        </p>
      ) : null}
      {hasConnections ? (
        <p className={styles.small}>
          Upload the whole file. People already here are updated, not added twice. People who are
          not in the new file are marked, not removed.
        </p>
      ) : null}
    </div>
  );
}
