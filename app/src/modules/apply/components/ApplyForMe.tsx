'use client';

import { useState } from 'react';
import { allowSiteAction, approveJobsAction } from '@/app/actions/apply';
import { Problem, useRun } from '@/components/forms';
import { Button, Dialog, useToast } from '@/components/ui';
import type { RunnerSite } from '../runner-contract';
import type { SendingChoice } from '../queue';
import { CHOICES, groupOf, pressesOn, type ChoiceGroup } from '../runner-sites';
import styles from './apply.module.css';
import { beforeSending, jobs as countJobs } from './say';

export interface Approved {
  roleId: number;
  version: string;
  site: RunnerSite;
}

/**
 * Yes to what they just read. The first time for a kind of site it says what that site's rules
 * are and what could happen, and the yes to that is kept with its date.
 */
export function ApplyForMe({
  jobs,
  choices,
  onDone,
}: {
  jobs: Approved[];
  choices: SendingChoice[];
  onDone?: () => void;
}) {
  const toast = useToast();
  const [isAsking, setAsking] = useState(false);
  const { pending, error, run, setError } = useRun();
  const missing = [...new Set(jobs.map(({ site }) => groupOf(site)))].filter(
    (group) => !choices.some((one) => one.group === group && one.isOn),
  );
  /** Nothing here is filled in by Rolish, so nothing says that it is. */
  const isByHand = jobs.length === 1 && pressesOn(jobs[0]!.site) === 'by_hand';
  const send = () =>
    run(
      async () => {
        for (const group of missing) {
          const answer = await allowSiteAction({ group, version: CHOICES[group].version });
          if (!answer.ok) return answer;
        }
        return approveJobsAction({
          jobs: jobs.map(({ roleId, version }) => ({ roleId, version })),
        });
      },
      () => {
        setAsking(false);
        toast(jobs.length === 1 ? 'In line.' : `${countJobs(jobs.length)} in line.`);
        onDone?.();
      },
    );
  return (
    <>
      <Button
        variant="primary"
        busy={pending}
        disabled={jobs.length === 0}
        aria-haspopup={missing.length > 0 ? 'dialog' : undefined}
        onClick={() => (missing.length > 0 ? setAsking(true) : send())}
      >
        {isByHand
          ? 'Open it in my Chrome'
          : jobs.length > 1
            ? `Apply to ${jobs.length} for me`
            : 'Apply for me'}
      </Button>
      {!isAsking ? <Problem error={error} /> : null}
      <Dialog
        title={
          missing.length === 1
            ? `Let Rolish ${isByHand ? 'help' : 'apply'} on ${CHOICES[missing[0]!].name}?`
            : 'Let Rolish apply for you?'
        }
        isAlert
        isSheet
        isOpen={isAsking}
        isLocked={pending}
        onClose={() => {
          setAsking(false);
          setError(null);
        }}
        actions={
          <>
            <Button variant="primary" busy={pending} onClick={send}>
              {isByHand ? 'Allow' : 'Allow and apply'}
            </Button>
            <Button
              variant="quiet"
              data-autofocus
              disabled={pending}
              onClick={() => setAsking(false)}
            >
              Not now
            </Button>
          </>
        }
      >
        {missing.map((group) => (
          <ChoicePoints key={group} group={group} isNamed={missing.length > 1} />
        ))}
        <div className={styles.points}>
          <ul>
            {linesFor(
              jobs.map(({ site }) => site),
              choices,
            ).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
        <p className={styles.quiet}>You can turn it off in Job sites whenever you like.</p>
        <Problem error={error} />
      </Dialog>
    </>
  );
}

const linesFor = (sites: RunnerSite[], choices: SendingChoice[]) =>
  beforeSending(sites, (site) =>
    choices.some(({ group, mayPress }) => group === groupOf(site) && mayPress),
  );

/** What is sent, who presses and when it goes. Read before every yes. */
export function BeforeSending({
  sites,
  choices,
}: {
  sites: RunnerSite[];
  choices: SendingChoice[];
}) {
  return (
    <span className={styles.before} data-testid="before-sending">
      {linesFor(sites, choices).map((line) => (
        <span key={line}>{line}</span>
      ))}
      <span>Goes when Chrome is next open on your computer.</span>
    </span>
  );
}

export function ChoicePoints({ group, isNamed }: { group: ChoiceGroup; isNamed?: boolean }) {
  return (
    <div className={styles.points}>
      {isNamed ? <h3>{CHOICES[group].name}</h3> : null}
      <ul>
        {CHOICES[group].points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
    </div>
  );
}
