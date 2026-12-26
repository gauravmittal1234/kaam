'use client';

import { useState } from 'react';
import { approveConnectionAction, denyConnectionAction } from '@/app/actions/assistant';
import { Button, Card, CardBody, Icon } from '@/components/ui';
import { CAN_DRAFT, CAN_READ } from '../constants';
import styles from './assistant.module.css';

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

/** What an app asks for, in full, before anything is connected. */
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
        <CardBody className={styles.body} role="status">
          <h1 className={styles.consentTitle}>
            {left === 'approve' ? `Going back to ${appName}` : 'Nothing was connected'}
          </h1>
          <p className={styles.text}>
            {left === 'approve'
              ? 'It finishes connecting by itself. If this page stays here, go back to your assistant; you can close this tab.'
              : 'You can close this tab.'}
          </p>
        </CardBody>
      </Card>
    );
  }

  return (
    <Card data-testid="consent">
      <CardBody className={styles.body}>
        <div>
          <h1 className={styles.consentTitle}>{appName} wants to use Rolish as you</h1>
          <p className={styles.small}>Signed in as {person}</p>
        </div>
        <p className={isChecked ? styles.note : styles.warn}>
          <Icon name={isChecked ? 'info' : 'alert'} size="sm" />
          <span>
            {isChecked
              ? `This name comes from ${appSite}.`
              : 'Rolish has not checked this name: an app can call itself anything.'}{' '}
            {returnsTo
              ? `Approving sends you to ${returnsTo}.`
              : 'Approving hands access to an app on this computer.'}{' '}
            Go on only if you started this yourself, just now.
          </span>
        </p>
        <div className={styles.grant}>
          <h2>It will be able to read</h2>
          <ul className={styles.rules}>
            {CAN_READ.map((item) => (
              <li key={item}>
                <Icon name="check" size="sm" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        {wantsDrafts ? (
          <div className={styles.grant}>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={allowDrafts}
                onChange={(event) => setAllowDrafts(event.target.checked)}
              />
              <span>Let it prepare drafts too</span>
            </label>
            <ul className={styles.rules} data-off={allowDrafts ? undefined : ''}>
              {CAN_DRAFT.map((item) => (
                <li key={item}>
                  <Icon name={allowDrafts ? 'check' : 'x'} size="sm" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className={styles.grant}>
          <h2>It can never</h2>
          <ul className={styles.rules}>
            <li data-never="">
              <Icon name="lock" size="sm" />
              <span>Send, approve, book, pay, delete or change your profile</span>
            </li>
          </ul>
        </div>
        <p className={styles.small}>
          What it reads goes to the company that runs the assistant. You can remove it at any time
          under Connect your AI.
        </p>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.buttons}>
          <Button
            variant="quiet"
            busy={doing === 'deny'}
            disabled={doing !== null}
            onClick={() => answer('deny')}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={doing === 'approve'}
            disabled={doing !== null}
            onClick={() => answer('approve')}
          >
            Approve
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
