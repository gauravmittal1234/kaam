'use client';

import { useState } from 'react';
import { approveConnectionAction, denyConnectionAction } from '@/app/actions/assistant';
import { Button, Card, Icon } from '@/components/ui';
import { CAN_DRAFT, CAN_READ } from '../constants';
import styles from './assistant.module.css';
import { Glyph } from './ConnectControls';

interface ConsentProps {
  query: string;
  appName: string;
  isChecked: boolean;
  appSite: string | null;
  returnsTo: string | null;
  wantsDrafts: boolean;
  /** Who is signed in, so that nobody connects the wrong account. */
  person: string;
}

/** What an app asks for, before anything is connected: who, what, and what it never can. */
export function ConsentCard(props: ConsentProps) {
  const { query, appName, isChecked, appSite, returnsTo, wantsDrafts, person } = props;
  const [allowDrafts, setAllowDrafts] = useState(wantsDrafts);
  const [doing, setDoing] = useState<'approve' | 'deny' | null>(null);
  const [left, setLeft] = useState<'approve' | 'deny' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const answer = async (choice: 'approve' | 'deny') => {
    setDoing(choice);
    setError(null);
    try {
      const result = await (choice === 'approve'
        ? approveConnectionAction(query, allowDrafts)
        : denyConnectionAction(query));
      if (result.ok) {
        setLeft(choice);
        window.location.assign(result.redirectTo);
        return;
      }
      setError(result.error);
    } catch {
      setError('That did not reach Rolish. Check your connection and try again.');
    }
    setDoing(null);
  };

  if (left) {
    return (
      <Card>
        <div className={styles.consent} role="status">
          <Joined isDone={left === 'approve'} isOff={left === 'deny'} />
          <div className={styles.consentHead}>
            <h1>{left === 'approve' ? `Going back to ${appName}` : 'Nothing was connected'}</h1>
            <p>
              {left === 'approve'
                ? 'It finishes connecting by itself. If this page stays here, go back to your assistant; you can close this tab.'
                : 'You can close this tab.'}
            </p>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card data-testid="consent">
      <div className={styles.consent}>
        <Joined />
        <div className={styles.consentHead}>
          <h1>{appName} wants to use Rolish as you</h1>
          <p>Signed in as {person}</p>
        </div>
        <ul className={styles.grants}>
          <li>
            <span className={styles.tile}>
              <Icon name="eye" />
            </span>
            <div>
              <h2>Read</h2>
              <p>
                Your profile, matches, pitches and conversations, never your minimum or current pay
              </p>
              <Everything items={CAN_READ} label="All it can read" />
            </div>
          </li>
          {wantsDrafts ? (
            <li data-off={allowDrafts ? undefined : ''}>
              <span className={styles.tile}>
                <Icon name="edit" />
              </span>
              <div>
                <h2>Prepare</h2>
                <p>Drafts that wait for you, and stages on your tracker</p>
                <Everything items={CAN_DRAFT} label="All it can prepare" />
              </div>
              <label className={styles.switch}>
                <input
                  type="checkbox"
                  role="switch"
                  checked={allowDrafts}
                  onChange={(event) => setAllowDrafts(event.target.checked)}
                />
                <span className="visually-hidden">Let it prepare drafts too</span>
                <i aria-hidden="true" />
              </label>
            </li>
          ) : null}
          <li data-never="">
            <span className={styles.tile}>
              <Icon name="lock" />
            </span>
            <div>
              <h2>Never</h2>
              <p>Send, approve, book, pay, delete or change your profile</p>
            </div>
          </li>
        </ul>
        <p className={isChecked ? styles.note : styles.warn}>
          <Icon name={isChecked ? 'info' : 'alert'} size="sm" />
          <span>
            <b>Go on only if you started this yourself, just now.</b>{' '}
            {isChecked
              ? `This name comes from ${appSite}.`
              : 'Rolish has not checked this name: an app can call itself anything.'}{' '}
            {returnsTo
              ? `Approving sends you to ${returnsTo}.`
              : 'Approving hands access to an app on this computer.'}
          </span>
        </p>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.answers}>
          <Button
            variant="primary"
            busy={doing === 'approve'}
            disabled={doing !== null && doing !== 'approve'}
            onClick={() => answer('approve')}
          >
            Approve
          </Button>
          <Button
            variant="quiet"
            busy={doing === 'deny'}
            disabled={doing !== null && doing !== 'deny'}
            onClick={() => answer('deny')}
          >
            Cancel
          </Button>
        </div>
        <p className={styles.last}>
          What it reads goes to the company that runs the assistant. You can remove it at any time
          under Connect your AI.
        </p>
      </div>
    </Card>
  );
}

/** The app and Rolish, and the line between them. */
function Joined({ isDone, isOff }: { isDone?: boolean; isOff?: boolean }) {
  return (
    <div className={styles.joined} data-done={isDone || undefined} data-off={isOff || undefined}>
      <Glyph of="app" />
      <svg viewBox="0 0 88 40" width="88" height="40" aria-hidden="true">
        <path d="M4 20h80" />
        <circle cx="44" cy="20" r="12" />
        <path
          d={isOff ? 'M40 16l8 8M48 16l-8 8' : isDone ? 'M39 20l4 4 7-8' : 'M44 15v10M39 20h10'}
        />
      </svg>
      <span className={styles.rolish} />
    </div>
  );
}

function Everything({ items, label }: { items: readonly string[]; label: string }) {
  return (
    <details>
      <summary>
        {label}
        <Icon name="down" size="sm" />
      </summary>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </details>
  );
}
