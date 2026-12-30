'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { keepMailJobsAction, readMailAction, takeReceiptAction } from '@/app/actions/apply';
import { Problem, useRun } from '@/components/forms';
import {
  ActionBar,
  Button,
  Card,
  CardBody,
  CardHeader,
  SelectField,
  TextAreaField,
  useToast,
} from '@/components/ui';
import type { MailRead } from '../mail/read';
import { htmlToMailText, MAIL_CHARS } from '../mail/text';
import { SITES, siteOf } from '../sites';
import { jobs as countJobs } from './say';
import styles from './apply.module.css';

type Found = Extract<MailRead, { kind: 'jobs' }>;

/** A job alert, or "we got your application", pasted from the inbox. The email is not kept. */
export function AddFromMail() {
  const router = useRouter();
  const toast = useToast();
  const [text, setText] = useState('');
  const [site, setSite] = useState('');
  const [read, setRead] = useState<MailRead | null>(null);
  const [off, setOff] = useState<number[]>([]);
  const { pending, error, run, setError } = useRun();
  const startAgain = () => {
    setRead(null);
    setText('');
    setOff([]);
  };

  if (read?.kind === 'jobs') {
    return (
      <FoundJobs
        read={read}
        off={off}
        onToggle={(place) =>
          setOff(off.includes(place) ? off.filter((one) => one !== place) : [...off, place])
        }
        pending={pending}
        error={error}
        onBack={startAgain}
        onKeep={() =>
          run(
            () =>
              keepMailJobsAction({
                site: read.site,
                jobs: read.jobs.filter((_, place) => !off.includes(place)),
              }),
            ({ added, known }) => {
              toast(
                added > 0
                  ? `${countJobs(added)} added.`
                  : `You had ${known === 1 ? 'it' : 'them'} already.`,
              );
              router.push('/ready');
            },
          )
        }
      />
    );
  }
  if (read?.kind === 'received') {
    return (
      <Card data-edge>
        <CardHeader
          title={`${siteOf(read.site)?.name ?? read.site} has your application`}
          subtitle={`${read.job.title} at ${read.job.company}`}
        />
        <CardBody className={styles.form}>
          <Problem error={error} />
          <div className={styles.acts}>
            <Button
              variant="primary"
              busy={pending}
              onClick={() =>
                run(
                  () => takeReceiptAction({ site: read.site, job: read.job }),
                  () => {
                    toast('Applied. It is in Applications.');
                    router.push('/ready');
                  },
                )
              }
            >
              Mark as applied
            </Button>
            <Button variant="quiet" disabled={pending} onClick={startAgain}>
              Start again
            </Button>
          </div>
        </CardBody>
      </Card>
    );
  }
  const isNothing = read?.kind === 'nothing';
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) return setError('Paste the email first.');
        run(
          () => readMailAction({ text, site: site || null }),
          (result) => setRead(result.read),
        );
      }}
    >
      <Card data-edge>
        <CardBody className={styles.form}>
          {isNothing ? (
            <p className={styles.needs} role="status">
              {read.site
                ? 'We found no job in this text. Copy the whole email, or add the job by its link.'
                : 'Say which site sent it, and try again.'}
            </p>
          ) : null}
          <TextAreaField
            label="The email"
            name="mail"
            rows={8}
            maxLength={MAIL_CHARS}
            value={text}
            disabled={pending}
            onChange={(event) => {
              setText(event.target.value);
              setError(null);
            }}
            onPaste={(event) => {
              // The links of the jobs are in the HTML. It is read as text, and never drawn.
              const html = event.clipboardData.getData('text/html');
              const lines = html ? htmlToMailText(html).slice(0, MAIL_CHARS) : '';
              if (!lines.trim() || text.trim()) return;
              event.preventDefault();
              setText(lines);
            }}
            hint="A job alert, or a note that they got your application. We keep the jobs, not the email."
          />
          <SelectField
            label="Sent by"
            name="site"
            value={site}
            onChange={(event) => setSite(event.target.value)}
          >
            <option value="">Find out from the email</option>
            {SITES.map(({ key, name }) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </SelectField>
          <Problem error={error} />
          <div className={styles.deskActs}>
            <Button type="submit" variant="primary" busy={pending}>
              Find the jobs
            </Button>
          </div>
        </CardBody>
      </Card>
      <ActionBar isPhoneOnly>
        <Button type="submit" variant="primary" busy={pending}>
          Find the jobs
        </Button>
      </ActionBar>
    </form>
  );
}

function FoundJobs({
  read,
  off,
  onToggle,
  onKeep,
  onBack,
  pending,
  error,
}: {
  read: Found;
  off: number[];
  onToggle: (place: number) => void;
  onKeep: () => void;
  onBack: () => void;
  pending: boolean;
  error: string | null;
}) {
  const count = read.jobs.length - off.length;
  return (
    <div className={styles.form}>
      <Card data-edge>
        <CardHeader
          title={`${countJobs(read.jobs.length)} from ${siteOf(read.site)?.name ?? read.site}`}
          subtitle={
            read.skipped > 0
              ? `${read.skipped} more could not be read. Add them by link.`
              : undefined
          }
        />
        <ul className={styles.found}>
          {read.jobs.map((job, place) => (
            <li key={`${place}${job.title}`}>
              <label>
                <input
                  type="checkbox"
                  checked={!off.includes(place)}
                  onChange={() => onToggle(place)}
                />
                <span>
                  <b>{job.title}</b>
                  <small>{[job.company, job.place].filter(Boolean).join(' · ')}</small>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <Problem error={error} />
      </Card>
      <ActionBar>
        <Button variant="quiet" disabled={pending} onClick={onBack}>
          Start again
        </Button>
        <Button variant="primary" busy={pending} disabled={count === 0} onClick={onKeep}>
          Add {countJobs(count)}
        </Button>
      </ActionBar>
    </div>
  );
}
