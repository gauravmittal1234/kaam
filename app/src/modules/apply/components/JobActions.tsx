'use client';

import { useState } from 'react';
import {
  addPostAction,
  noteOpenedAction,
  prepareJobAction,
  sayAppliedAction,
} from '@/app/actions/apply';
import { Problem, reach, useRun } from '@/components/forms';
import {
  ActionBar,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Icon,
  TextAreaField,
  useToast,
} from '@/components/ui';
import { useRouter } from 'next/navigation';
import type { NaukriResumeView } from '../profile-resume';
import type { SendingChoice } from '../queue';
import { ApplyForMe, BeforeSending, type Approved } from './ApplyForMe';
import styles from './apply.module.css';

/** Make everything for one job. When only its title is known, its post can be pasted first. */
export function PrepareJob({
  roleId,
  runsLeft,
  isBare,
  asked = [],
  isAgain,
}: {
  roleId: number;
  runsLeft: number;
  isBare: boolean;
  /** Their own skills that the post names. */
  asked?: string[];
  isAgain?: boolean;
}) {
  const router = useRouter();
  const [post, setPost] = useState('');
  const { pending, error, run } = useRun();
  const go = () =>
    run(async () => {
      let id = roleId;
      if (post.trim()) {
        const added = await addPostAction(roleId, post);
        if (!added.ok) return added;
        id = added.roleId;
      }
      const made = await prepareJobAction(id);
      if (made.ok && id !== roleId) router.replace(`/ready/${id}`);
      return made;
    });
  if (isAgain) {
    return (
      <>
        <Button size="sm" variant="quiet" busy={pending} onClick={go}>
          Make it again
        </Button>
        <Problem error={error} />
      </>
    );
  }
  return (
    <div className={styles.form}>
      <Card data-edge>
        <CardHeader
          title="Get ready"
          subtitle="A resume for this job and a short answer to “Why this role?”"
        />
        <CardBody className={styles.form}>
          {asked.length > 0 ? (
            <div className={styles.asked}>
              <h3>They ask for, and you have</h3>
              <ul>
                {asked.map((skill) => (
                  <li key={skill}>{skill}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {isBare ? (
            <TextAreaField
              label="Text of the job (optional)"
              name="post"
              rows={6}
              maxLength={20_000}
              value={post}
              disabled={pending}
              onChange={(event) => setPost(event.target.value)}
              hint="Open the job, copy its text and paste it. The resume then follows what they ask."
            />
          ) : null}
          <p className={styles.quiet} role="status">
            {pending
              ? 'Making your resume. This takes a few seconds.'
              : runsLeft > 0
                ? `AI writes it from your own facts. ${runsLeft} left today, none from your plan.`
                : 'Today’s AI resumes are used up. This one is made from your own words.'}
          </p>
          <Problem error={error} />
          <div className={styles.deskActs}>
            <Button variant="primary" busy={pending} onClick={go}>
              Get ready
            </Button>
          </div>
        </CardBody>
      </Card>
      <ActionBar isPhoneOnly>
        <Button variant="primary" busy={pending} onClick={go}>
          Get ready
        </Button>
      </ActionBar>
    </div>
  );
}

/** The main thing to do with a job that is ready: let Rolish send it, or open its page. */
export function SendJob({
  job,
  choices,
  naukri,
  link,
  roleId,
}: {
  /** Null: Rolish does not send there. */
  job: Approved | null;
  choices: SendingChoice[];
  naukri: NaukriResumeView;
  link: { url: string; name: string; isExact: boolean } | null;
  roleId: number;
}) {
  const router = useRouter();
  const open = link ? (
    <ButtonLink
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      variant={job ? 'quiet' : 'primary'}
      onClick={() => {
        // The page opens whether or not this is kept.
        void reach(() => noteOpenedAction(roleId)).then(() => router.refresh());
      }}
    >
      {job ? 'Open it myself' : link.isExact ? 'Open and apply' : `Look for it on ${link.name}`}
      <Icon name="external" size="sm" />
    </ButtonLink>
  ) : null;
  return (
    <ActionBar
      note={
        job ? (
          <BeforeSending sites={[job.site]} choices={choices} naukri={naukri} />
        ) : link ? (
          `Opens ${link.name === 'Company’s page' ? 'the company’s page' : link.name}. Your answers stay here to copy.`
        ) : (
          'No link is known for this job.'
        )
      }
    >
      {open}
      {job ? <ApplyForMe jobs={[job]} choices={choices} naukri={naukri} /> : null}
    </ActionBar>
  );
}

/** Asked when they come back from the job's page. */
export function DidYouApply({ roleId }: { roleId: number }) {
  const toast = useToast();
  const { pending, error, run } = useRun();
  return (
    <div className={styles.ask} role="group" aria-label="Did you apply?">
      <b>Did you apply?</b>
      <div>
        <Button
          size="sm"
          variant="primary"
          busy={pending}
          onClick={() =>
            run(
              () => sayAppliedAction(roleId, true),
              () => toast('Applied. It is in Applications.'),
            )
          }
        >
          Yes, I applied
        </Button>
        <Button
          size="sm"
          variant="quiet"
          disabled={pending}
          onClick={() => run(() => sayAppliedAction(roleId, false))}
        >
          Not yet
        </Button>
      </div>
      <Problem error={error} />
    </div>
  );
}
