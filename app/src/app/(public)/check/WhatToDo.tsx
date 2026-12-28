import { ButtonLink, Card, Icon } from '@/components/ui';
import styles from './check.module.css';

/**
 * Always on the page, before and after a check. The helpline and the portal are as the National
 * Cyber Crime Reporting Portal gives them on its own first page (read 29 Dec 2026).
 */
export function WhatToDo() {
  return (
    <Card className={styles.todo} data-testid="what-to-do">
      <section aria-labelledby="todo-title">
        <h2 id="todo-title">What to do next</h2>
        <ol>
          <li>
            <b>Never pay for a job.</b> Not for a form, training, a laptop or an interview.
          </li>
          <li>
            <b>Find the job on the company’s own website.</b> Search for the company yourself. Do
            not use the link you were sent.
          </li>
          <li>
            <b>Ask the company.</b> Use the contact on its website, and ask if this job and this
            person are theirs.
          </li>
        </ol>
      </section>
      <section className={styles.lost} aria-labelledby="lost-title">
        <h2 id="lost-title">Already lost money?</h2>
        <p>Call 1930, the government’s helpline for online money fraud, or report it online.</p>
        <div className={styles.lostLinks}>
          <ButtonLink href="tel:1930">Call 1930</ButtonLink>
          <ButtonLink href="https://cybercrime.gov.in" target="_blank" rel="noopener noreferrer">
            Report on cybercrime.gov.in
            <Icon name="external" size="sm" />
          </ButtonLink>
        </div>
      </section>
    </Card>
  );
}
