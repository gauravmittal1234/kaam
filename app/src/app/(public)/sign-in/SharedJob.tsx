import type { ReactNode } from 'react';
import { ButtonLink, CompanyMark } from '@/components/ui';
import { descriptionBlocks } from '@/lib/description-blocks';
import { shownName } from '@/lib/shown-name';
import type { SharedRole } from '@/modules/hiring';
import { postingSections } from '@/modules/matching';
import styles from './SharedJob.module.css';

/**
 * The job whose link was opened, to read in full before anything is asked, with the way in
 * beside it. Only what the company published.
 */
export function SharedJob({
  job,
  logo,
  children,
}: {
  job: SharedRole;
  logo?: string;
  /** The way in. */
  children: ReactNode;
}) {
  const facts: [string, string | null][] = [
    ['Place', job.place],
    ['Work', job.work],
    ['Experience', job.experience],
    ['Skills', job.skills.join(', ')],
  ];
  return (
    <div className={styles.page}>
      <article className={styles.job} data-testid="shared-job">
        <header>
          <CompanyMark name={job.companyName} logo={logo} size="lg" />
          <div>
            <h1>{job.title}</h1>
            <p>{shownName(job.companyName)}</p>
          </div>
        </header>
        <p className={styles.pay} data-stated={job.pay !== null || undefined}>
          {job.pay ?? 'Pay not stated'}
        </p>
        <dl>
          {facts.map(([name, value]) =>
            value ? (
              <div key={name} data-fact={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ) : null,
          )}
        </dl>
        <div className={styles.words}>
          {/* Text from outside: rendered as text, in the order it came. */}
          {postingSections(job.description).map((section, index) => (
            <section key={index}>
              <h2>{section.title ?? 'About the job'}</h2>
              {descriptionBlocks(section.text).map((block, at) =>
                block.kind === 'list' ? (
                  <ul key={at}>
                    {block.items.map((item, itemAt) => (
                      <li key={itemAt}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p key={at}>{block.text}</p>
                ),
              )}
            </section>
          ))}
        </div>
      </article>
      <section id="apply" className={styles.apply} aria-label="Apply">
        {children}
      </section>
      <div className={styles.bar}>
        <ButtonLink href="#apply" variant="primary" block>
          Apply
        </ButtonLink>
      </div>
    </div>
  );
}
