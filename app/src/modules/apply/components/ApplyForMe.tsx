'use client';

import { useState } from 'react';
import { allowSiteAction, approveJobsAction, saveNaukriResumeAction } from '@/app/actions/apply';
import { Problem, useRun } from '@/components/forms';
import { Button, Dialog, useToast } from '@/components/ui';
import type { RunnerSite } from '../runner-contract';
import type { NaukriResumeView } from '../profile-resume';
import type { SendingChoice } from '../queue';
import { CHOICES, groupOf, pressesOn, type ChoiceGroup } from '../runner-sites';
import styles from './apply.module.css';
import { asChoice, openIn, pickOf, ResumeChoice } from './NaukriResume';
import { beforeSending, jobs as countJobs, type OnNaukri } from './say';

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
  naukri,
  onDone,
}: {
  jobs: Approved[];
  choices: SendingChoice[];
  naukri: NaukriResumeView;
  onDone?: () => void;
}) {
  const toast = useToast();
  const [isAsking, setAsking] = useState(false);
  const { pending, error, run, setError } = useRun();
  const missing = [...new Set(jobs.map(({ site }) => groupOf(site)))].filter(
    (group) => !choices.some((one) => one.group === group && one.isOn),
  );
  /** Which resume Naukri sends is asked with the switch, and once of those who had it on before. */
  const [pick, setPick] = useState(pickOf(naukri));
  const asksResume =
    missing.includes('naukri') ||
    (naukri.mode === null && jobs.some((one) => one.site === 'naukri'));
  const choose = (next: typeof pick) => {
    setPick(next);
    setError(null);
  };
  const mustAsk = missing.length > 0 || asksResume;
  /** Nothing here is filled in by Rolish, so nothing says that it is. */
  const isByHand = jobs.length === 1 && pressesOn(jobs[0]!.site) === 'by_hand';
  const send = () => {
    const open = asksResume ? openIn(pick) : null;
    if (open) return setError(open);
    run(
      async () => {
        for (const group of missing) {
          const answer = await allowSiteAction({
            group,
            version: CHOICES[group].version,
            ...(group === 'naukri' ? { resume: asChoice(pick) } : {}),
          });
          if (!answer.ok) return answer;
        }
        if (asksResume && !missing.includes('naukri')) {
          const answer = await saveNaukriResumeAction(asChoice(pick));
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
  };
  return (
    <>
      <Button
        variant="primary"
        busy={pending}
        disabled={jobs.length === 0}
        aria-haspopup={mustAsk ? 'dialog' : undefined}
        onClick={() => (mustAsk ? setAsking(true) : send())}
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
          missing.length === 0
            ? 'Your Naukri resume'
            : missing.length === 1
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
              {isByHand ? 'Allow' : missing.length > 0 ? 'Allow and apply' : 'Apply'}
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
        {asksResume ? <ResumeChoice view={naukri} pick={pick} onPick={choose} /> : null}
        <div className={styles.points}>
          <ul>
            {linesFor(
              jobs.map(({ site }) => site),
              choices,
              // What they are choosing right above says it already.
              asksResume ? { ...naukri, mode: null } : naukri,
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

const linesFor = (sites: RunnerSite[], choices: SendingChoice[], naukri: OnNaukri) =>
  beforeSending(
    sites,
    (site) => choices.some(({ group, mayPress }) => group === groupOf(site) && mayPress),
    naukri,
  );

/** What is sent, who presses and when it goes. Read before every yes. */
export function BeforeSending({
  sites,
  choices,
  naukri,
}: {
  sites: RunnerSite[];
  choices: SendingChoice[];
  naukri: OnNaukri;
}) {
  return (
    <span className={styles.before} data-testid="before-sending">
      {linesFor(sites, choices, naukri).map((line) => (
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
