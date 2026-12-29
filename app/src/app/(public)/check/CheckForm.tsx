'use client';

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { checkAction } from '@/app/actions/check';
import { reach } from '@/components/forms';
import { Button, Card, Icon, TextAreaField, type IconName } from '@/components/ui';
import { CHECK_CHARS, redact } from '@/modules/check/redact';
import type { CheckResult, Finding, Tone } from '@/modules/check/types';
import styles from './check.module.css';

const TONE: Record<Tone, { icon: IconName; label: string }> = {
  stop: { icon: 'alert', label: 'Warning sign' },
  care: { icon: 'flag', label: 'Look into this' },
  found: { icon: 'check', label: 'Matches' },
  unknown: { icon: 'info', label: 'Could not tell' },
};

/**
 * One box, one button, then the answer. This is not a <form> on purpose: without scripts a form
 * would send the text as it was pasted, and contacts are hidden here, before anything is sent.
 */
export function CheckForm({ whatToDo, addStep }: { whatToDo: ReactNode; addStep: ReactNode }) {
  const [result, setResult] = useState<{ value: CheckResult; isCut: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, start] = useTransition();
  const page = useRef<HTMLDivElement>(null);
  const answer = useRef<HTMLHeadingElement>(null);
  const box = () => page.current?.querySelector('textarea') ?? null;

  useEffect(() => {
    if (!result) return;
    answer.current?.focus({ preventScroll: true });
    answer.current?.closest('section')?.scrollIntoView({ block: 'start' });
  }, [result]);

  const check = () => {
    const typed = box()?.value ?? '';
    setError(null);
    if (!typed.trim()) {
      setResult(null);
      setError('Paste a message, link or email address.');
      box()?.focus();
      return;
    }
    start(async () => {
      const outcome = await reach(() => checkAction(redact(typed)));
      if (outcome.ok) setResult({ value: outcome.result, isCut: typed.length > CHECK_CHARS });
      else {
        setResult(null);
        setError(outcome.error);
      }
    });
  };
  const startAgain = () => {
    setResult(null);
    setError(null);
    const input = box();
    if (!input) return;
    input.value = '';
    input.focus();
  };

  return (
    <div ref={page} className={styles.page}>
      <header className={styles.head}>
        <h1>Is this job real?</h1>
        <p>
          Not sure about a job message? Paste it here and see what we can check. Free, no account.
        </p>
      </header>
      <Card className={styles.card}>
        <TextAreaField
          label="Job message, job link or recruiter’s email address"
          name="text"
          rows={4}
          autoComplete="off"
          spellCheck={false}
          error={error}
          onChange={() => setError(null)}
          hint={
            <span className={styles.privacy}>
              <Icon name="lock" size="sm" />
              We hide phone numbers and email names before sending, and keep nothing you paste.
            </span>
          }
        />
        <Button variant="primary" busy={isPending} className={styles.go} onClick={check}>
          Check it
        </Button>
        <noscript>
          <p className={styles.privacy}>
            This check needs JavaScript, because it hides contacts before sending.
          </p>
        </noscript>
      </Card>
      {result ? (
        <section className={styles.result} aria-busy={isPending} data-testid="check-result">
          <div className={styles.answer} data-tone={result.value.tone} data-testid="check-answer">
            <Icon name={result.value.tone === 'found' ? 'info' : TONE[result.value.tone].icon} />
            <div>
              <h2 ref={answer} tabIndex={-1}>
                {result.value.title}
              </h2>
              <p>{result.value.text}</p>
              {result.value.tone === 'stop' ? (
                <p>
                  Already paid? <a href="tel:1930">Call 1930</a>
                </p>
              ) : null}
            </div>
          </div>
          <Card>
            <h3 className={styles.listTitle}>What we checked</h3>
            <ul className={styles.findings}>
              {result.value.findings.map((finding) => (
                <FindingRow key={finding.title} finding={finding} />
              ))}
            </ul>
            <div className={styles.foot}>
              {result.isCut ? (
                <p>
                  The text is very long. We checked its first {CHECK_CHARS.toLocaleString('en-IN')}{' '}
                  characters.
                </p>
              ) : null}
              <Button variant="quiet" onClick={startAgain}>
                Check another
              </Button>
            </div>
          </Card>
        </section>
      ) : null}
      {whatToDo}
      {/* Nobody is asked to go for a job that has something wrong with it. */}
      {result && (result.value.tone === 'found' || result.value.tone === 'unknown')
        ? addStep
        : null}
    </div>
  );
}

function FindingRow({ finding }: { finding: Finding }) {
  const { tone, title, text, quote, facts = [], source, link } = finding;
  return (
    <li data-tone={tone} data-testid="check-finding">
      <span className={styles.mark}>
        <Icon name={TONE[tone].icon} size="sm" />
      </span>
      <div className={styles.what}>
        <p className={styles.tone}>{TONE[tone].label}</p>
        <h4>{title}</h4>
        {quote ? <q>{quote}</q> : null}
        <p>{text}</p>
        {facts.length > 0 ? (
          <dl>
            {facts.map(({ label, value }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <p className={styles.source}>
          Source: {source}
          {link ? (
            <a href={link.href} target="_blank" rel="noopener noreferrer nofollow">
              {link.label}
              <Icon name="external" size="sm" />
            </a>
          ) : null}
        </p>
      </div>
    </li>
  );
}
