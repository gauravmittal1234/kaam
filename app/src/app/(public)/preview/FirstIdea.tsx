'use client';

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  Button,
  Card,
  EmptyState,
  Icon,
  Segmented,
  SelectField,
  Skeleton,
  TextAreaField,
} from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import type { PreviewRole, RoleIdea } from '@/modules/preview';
import { MAX_RESUME_BYTES, MAX_RESUME_LETTERS, RESUME_TYPES } from '@/modules/preview/choices';
import styles from './idea.module.css';

type Way = 'file' | 'text';
const NO_ANSWER = 'We got no answer. Check your connection and try again.';
const sizeOf = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const nameOf = (role: PreviewRole) => `${role.title}, ${shownName(role.companyName)}`;

/**
 * One job's needs beside the visitor's own lines, before any account. The resume goes to
 * `/api/preview/resume` once and is not kept there; the answer lives in this page only.
 */
export function FirstIdea({
  roles,
  pickedId,
  isPicked,
  onPick,
  title,
  before,
  after,
}: {
  roles: PreviewRole[];
  pickedId: number;
  /** They chose this job themselves. If not, the first answer is about the job that fits best. */
  isPicked: boolean;
  onPick: (roleId: number) => void;
  title: RefObject<HTMLHeadingElement | null>;
  /** The last step, until there is an idea and once there is. */
  before: ReactNode;
  after: ReactNode;
}) {
  const [way, setWay] = useState<Way>('file');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isReading, setReading] = useState(false);
  const [ideas, setIdeas] = useState<RoleIdea[] | null>(null);
  const asked = useRef<AbortController | null>(null);
  useEffect(() => () => asked.current?.abort(), []);
  const role = roles.find((each) => each.roleId === pickedId) ?? (roles[0] as PreviewRole);

  function choose(picked: File | undefined) {
    if (!picked) return;
    setError(null);
    if (picked.size > MAX_RESUME_BYTES) {
      setFile(null);
      setError('That file is over 5 MB. Add a smaller one, or paste the text instead.');
    } else setFile(picked);
  }

  async function read() {
    setError(null);
    if (way === 'file' && !file) return setError('Choose your resume first.');
    if (way === 'text' && text.trim().length < 100)
      return setError('That is too short to be a resume. Paste the whole thing.');
    const body = new FormData();
    roles.forEach((each) => body.append('role', String(each.roleId)));
    if (way === 'file' && file) body.set('file', file, 'resume');
    else body.set('text', text);
    const stop = new AbortController();
    asked.current = stop;
    const timer = setTimeout(() => stop.abort(), 90_000);
    setReading(true);
    try {
      const response = await fetch('/api/preview/resume', {
        method: 'POST',
        body,
        signal: stop.signal,
      });
      const answer = (await response.json().catch(() => null)) as {
        ideas?: RoleIdea[];
        error?: string;
      } | null;
      if (!response.ok || !answer?.ideas) return setError(answer?.error ?? NO_ANSWER);
      setIdeas(answer.ideas);
      const best = answer.ideas.reduce<RoleIdea | null>(
        (most, each) => (each.pairs.length > (most?.pairs.length ?? 0) ? each : most),
        null,
      );
      if (!isPicked && best) onPick(best.roleId);
      // It has done its work here too.
      setFile(null);
      setText('');
      title.current?.focus({ preventScroll: true });
      title.current?.scrollIntoView({ block: 'start' });
    } catch {
      setError(NO_ANSWER);
    } finally {
      clearTimeout(timer);
      setReading(false);
    }
  }

  return (
    <>
      <section className={styles.idea} aria-labelledby="idea-title" data-testid="first-idea">
        <header className={styles.head}>
          <h2 id="idea-title" ref={title} tabIndex={-1}>
            {ideas ? 'Your resume beside the job' : 'Now see where you fit'}
          </h2>
          {ideas ? null : (
            <p>
              Pick a job and add your resume. We put what the job needs beside what you did, and
              start your page from it.
            </p>
          )}
        </header>
        <Card className={styles.card}>
          <SelectField
            label={ideas ? 'The job' : '1. The job'}
            name="idea-job"
            value={role.roleId}
            disabled={isReading}
            onChange={(event) => onPick(Number(event.target.value))}
          >
            {roles.map((each) => (
              <option key={each.roleId} value={each.roleId}>
                {nameOf(each)}
              </option>
            ))}
          </SelectField>
          {ideas ? (
            <Answer
              key={role.roleId}
              role={role}
              roles={roles}
              ideas={ideas}
              onPick={onPick}
              onAgain={() => setIdeas(null)}
            />
          ) : isReading ? (
            <div className={styles.reading}>
              <p role="status">
                <b>Reading your resume</b>
                <span>This usually takes a few seconds.</span>
              </p>
              <Skeleton lines={2} />
              <Skeleton lines={2} />
            </div>
          ) : (
            <form
              className={styles.form}
              autoComplete="off"
              onSubmit={(event) => {
                event.preventDefault();
                void read();
              }}
            >
              <div className={styles.resume} role="group" aria-labelledby="idea-resume">
                <div className={styles.ways}>
                  <span id="idea-resume">2. Your resume</span>
                  <Segmented<Way>
                    label="How to add it"
                    options={[
                      { value: 'file', label: 'Upload a file' },
                      { value: 'text', label: 'Paste the text' },
                    ]}
                    current={way}
                    onChange={(next) => {
                      setWay(next);
                      setError(null);
                    }}
                  />
                </div>
                {way === 'file' ? (
                  <label
                    className={styles.drop}
                    data-chosen={file ? '' : undefined}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      choose(event.dataTransfer.files[0]);
                    }}
                  >
                    <input
                      className="visually-hidden"
                      type="file"
                      accept={RESUME_TYPES}
                      aria-label="Resume file"
                      aria-describedby={`idea-file-hint idea-notice${error ? ' idea-error' : ''}`}
                      onChange={(event) => {
                        choose(event.target.files?.[0]);
                        event.target.value = '';
                      }}
                    />
                    <Icon name={file ? 'check' : 'upload'} />
                    <span>
                      <b>{file ? file.name : 'Choose your resume'}</b>
                      <small id="idea-file-hint">
                        {file
                          ? `${sizeOf(file.size)}. Press to choose another.`
                          : 'PDF or Word (.docx), up to 5 MB'}
                      </small>
                    </span>
                  </label>
                ) : (
                  <TextAreaField
                    label="Resume text"
                    hideLabel
                    name="idea-text"
                    rows={8}
                    maxLength={MAX_RESUME_LETTERS}
                    value={text}
                    onChange={(event) => {
                      setText(event.target.value);
                      setError(null);
                    }}
                    placeholder="Paste the whole resume here. The layout does not matter."
                  />
                )}
              </div>
              {error ? (
                <div id="idea-error" role="alert" className={styles.problem}>
                  <Icon name="alert" size="sm" />
                  <p>{error}</p>
                </div>
              ) : null}
              <div className={styles.notice} id="idea-notice" data-testid="resume-notice">
                <Icon name="shield" />
                <p>
                  <b>We read your resume once and forget it.</b> We compare it with these jobs by
                  fixed rules, with no AI. We do not save the file or its words, and no company sees
                  them.
                </p>
              </div>
              <Button type="submit" variant="primary" className={styles.go}>
                Compare with this job
              </Button>
            </form>
          )}
        </Card>
      </section>
      {ideas?.some((idea) => idea.roleId === role.roleId && idea.pairs.length > 0) ? after : before}
    </>
  );
}

function Answer({
  role,
  roles,
  ideas,
  onPick,
  onAgain,
}: {
  role: PreviewRole;
  roles: PreviewRole[];
  ideas: RoleIdea[];
  onPick: (roleId: number) => void;
  onAgain: () => void;
}) {
  const idea = ideas.find((each) => each.roleId === role.roleId);
  const fitOf = (each: PreviewRole) =>
    ideas.find(({ roleId }) => roleId === each.roleId)?.pairs.length ?? 0;
  const others = roles
    .filter((each) => each.roleId !== role.roleId && fitOf(each) > 0)
    .sort((a, b) => fitOf(b) - fitOf(a));
  const pairs = idea?.pairs ?? [];
  return (
    <div className={styles.answer} data-testid="idea-answer">
      {pairs.length > 0 ? (
        <>
          {idea?.opening ? <Opening text={idea.opening} /> : null}
          <h3>
            {pairs.length === 1 ? 'The match it comes from' : `${pairs.length} things that match`}
          </h3>
          <ul className={styles.pairs} data-testid="idea-pairs">
            {pairs.map((pair) => (
              <li key={pair.need}>
                <div>
                  <span>They need</span>
                  <p>
                    <Marked text={pair.need} word={pair.shared.need} />
                  </p>
                  <small>From the job post</small>
                </div>
                <i aria-hidden="true">
                  <Icon name="check" size="sm" />
                </i>
                <div>
                  <span>{pair.yours ? 'You did' : 'You have'}</span>
                  <p>
                    <Marked text={pair.yours ?? pair.skill} word={pair.shared.yours} />
                  </p>
                  <small>{pair.yours ? 'A line in your resume' : 'In your list of skills'}</small>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <EmptyState
          title={idea ? 'Nothing in your resume fits this job' : 'This job has just closed'}
          headingLevel={3}
          icon={idea ? 'search' : 'briefcase'}
          action={
            others[0] ? (
              <Button variant="primary" onClick={() => onPick((others[0] as PreviewRole).roleId)}>
                See a job that fits
              </Button>
            ) : undefined
          }
        >
          {idea
            ? 'We looked for the same skill or kind of work in both, and we do not guess. '
            : 'It was open when you searched. '}
          {others[0]
            ? `Your resume does fit ${nameOf(others[0])}.`
            : 'The other jobs in this list do not fit it either. Try another search at the top of this page.'}
        </EmptyState>
      )}
      {pairs.length > 0 && others.length > 0 ? (
        <div className={styles.others}>
          <h3>Your resume also fits</h3>
          <ul>
            {others.map((each) => (
              <li key={each.roleId}>
                <button type="button" onClick={() => onPick(each.roleId)}>
                  <span>
                    <b>{each.title}</b>
                    <small>{shownName(each.companyName)}</small>
                  </span>
                  <em>{fitOf(each) === 1 ? '1 match' : `${fitOf(each)} matches`}</em>
                  <Icon name="next" size="sm" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <Button variant="ghost" className={styles.again} onClick={onAgain}>
        Use another resume
      </Button>
    </div>
  );
}

/** The first line of the page, on a sheet, to copy: nothing here is saved. */
function Opening({ text }: { text: string }) {
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  return (
    <figure className={styles.sheet} data-testid="idea-opening">
      <figcaption>How your page could start</figcaption>
      <blockquote>{text}</blockquote>
      <Button
        size="sm"
        onClick={() =>
          navigator.clipboard.writeText(text).then(
            () => setCopied('yes'),
            () => setCopied('no'),
          )
        }
      >
        <Icon name={copied === 'yes' ? 'check' : 'copy'} size="sm" />
        {copied === 'yes' ? 'Copied' : 'Copy this line'}
      </Button>
      <p role="status" className={copied === 'no' ? undefined : 'visually-hidden'}>
        {copied === 'no'
          ? 'Your browser did not let us copy. Select the line and copy it.'
          : copied === 'yes'
            ? 'Copied'
            : ''}
      </p>
    </figure>
  );
}

/** The words that both lines share, marked, so that anyone can see why they stand together. */
function Marked({ text, word }: { text: string; word: string }) {
  const at = text.indexOf(word);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark>{word}</mark>
      {text.slice(at + word.length)}
    </>
  );
}
