'use client';

import { useState } from 'react';
import { addEmailRuleAction, removeEmailRuleAction } from '@/app/actions/email-rules';
import { Problem, useRun } from '@/components/forms';
import { Button, Card, CardHeader, Field, Icon } from '@/components/ui';
import type { EmailRule } from '../index';
import { MAX_RULE_CHARS, MAX_RULES, signOffAsked } from '../rules';
import styles from './email-rules.module.css';

const BOX = 'email-rule-text';

/** How the rule is kept, so that nobody trusts Rolish to watch for what it cannot see. */
function kept(rule: EmailRule): string {
  if (rule.signsAs) return `Emails end with “${rule.signsAs}”.`;
  if (signOffAsked(rule.body) !== null)
    return 'This is not the name on your resume, so emails end with that name.';
  if (rule.neverWords.length > 0)
    return `Rolish looks for ${rule.neverWords.map((word) => `“${word}”`).join(' and ')} in every draft and tells you.`;
  return 'The AI is told to follow this. Rolish cannot check it, so look for it when you read.';
}

/** Up to ten standing rules for the emails Rolish drafts. Each saves by itself. */
export function EmailRulesCard({
  rules,
  firstName,
}: {
  rules: EmailRule[];
  firstName: string | null;
}) {
  const { pending, error, run } = useRun();
  const [text, setText] = useState('');
  const isFull = rules.length >= MAX_RULES;
  const has = (rule: string) => rules.some((item) => item.body === rule);
  const examples = [
    'Never mention my notice period',
    ...(firstName && !rules.some((item) => signOffAsked(item.body) !== null)
      ? [`Sign off as ${firstName}`]
      : []),
    'Keep it under 100 words',
  ].filter((example) => !has(example));
  const add = (body: string) =>
    run(
      () => addEmailRuleAction(body),
      () => {
        setText('');
        document.getElementById(BOX)?.focus();
      },
    );
  return (
    <Card id="email-rules" className={styles.card} data-testid="email-rules">
      <CardHeader
        title="Rules for your emails"
        subtitle="Every pitch email, follow-up and reply Rolish drafts for you follows them."
      />
      <div className={styles.section}>
        {rules.length > 0 ? (
          <ul className={styles.rules} aria-label="Your rules">
            {rules.map((rule) => (
              <li key={rule.id}>
                <div>
                  <p>{rule.body}</p>
                  <small>{kept(rule)}</small>
                </div>
                <button
                  type="button"
                  aria-label={`Remove rule: ${rule.body}`}
                  disabled={pending}
                  onClick={() => run(() => removeEmailRuleAction(rule.id))}
                >
                  <Icon name="x" size="sm" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {isFull ? (
          <p className={styles.small}>That is {MAX_RULES} rules, the most you can have.</p>
        ) : (
          <form
            className={styles.add}
            onSubmit={(event) => {
              event.preventDefault();
              add(text);
            }}
          >
            <Field
              id={BOX}
              name="rule"
              label="Add a rule"
              value={text}
              maxLength={MAX_RULE_CHARS}
              autoComplete="off"
              placeholder="One rule, in your own words"
              onChange={(event) => setText(event.target.value)}
            />
            <Button type="submit" busy={pending} disabled={text.trim() === ''}>
              Add
            </Button>
          </form>
        )}
        <Problem error={error} />
        {!isFull && rules.length < 3 && examples.length > 0 ? (
          <div className={styles.examples} role="group" aria-label="Examples to add">
            {examples.map((example) => (
              <button key={example} type="button" disabled={pending} onClick={() => add(example)}>
                <Icon name="plus" size="sm" />
                {example}
              </button>
            ))}
          </div>
        ) : null}
        <p className={styles.small}>
          A rule changes how an email is written. It never lets in a claim that your resume does not
          back.
        </p>
      </div>
    </Card>
  );
}
