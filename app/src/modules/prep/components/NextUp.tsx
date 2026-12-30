import Link from 'next/link';
import { ButtonLink, CompanyMark } from '@/components/ui';
import { writeMoment } from '@/lib/india-time';
import { shownName } from '@/lib/shown-name';
import type { CompanyLogos } from '@/modules/companies';
import { countdown } from '../countdown';
import { Item } from './Item';
import type { Coming } from './PrepList';
import { SaidOf } from './SaidOf';
import { keyOf } from './store-key';
import styles from './next.module.css';

/** The interview that comes first: how far off it is, what is done for it, and what is left. */
export function NextUp({
  item,
  logos,
  now,
  practised,
}: {
  item: Coming;
  logos: CompanyLogos;
  now: Date;
  /** Practice interviews done with this preparation. */
  practised: number;
}) {
  const it = item.kind === 'prep' ? item.prep : item.interview;
  const off = it.startsAt ? countdown(it.startsAt, now) : null;
  const prep = item.kind === 'prep' ? item.prep : null;
  const isReady = prep?.status === 'ready';
  const pack = prep ? `/prep/${prep.id}` : `/prep/new?interview=${it.id}`;
  const practice = `/prep/${it.id}/practice`;
  return (
    <section
      data-tour="next-prep"
      className={styles.next}
      data-testid={prep ? 'prep-item' : 'prep-upcoming'}
      aria-labelledby="next-up"
    >
      <div className={styles.what}>
        <p className={styles.off}>{off && off !== 'Done' ? off : 'Time not fixed yet'}</p>
        <div className={styles.who}>
          <CompanyMark
            name={it.companyName}
            logo={logos.get(it.companyId ?? 0) ?? null}
            size="lg"
          />
          <div>
            <h2 id="next-up">
              <Link href={pack}>{it.roleTitle}</Link>
            </h2>
            <p>
              {shownName(it.companyName)}
              {it.startsAt ? `, ${writeMoment(it.startsAt)}` : ''}
            </p>
          </div>
        </div>
        <div className={styles.go}>
          {isReady ? (
            <>
              <ButtonLink href={practice} variant="primary">
                Practice interview
              </ButtonLink>
              <Link href={pack}>Read the preparation</Link>
            </>
          ) : (
            <ButtonLink href={pack} variant="primary">
              {!prep ? 'Prepare me' : prep.status === 'failed' ? 'Try again' : 'See how far it is'}
            </ButtonLink>
          )}
        </div>
      </div>
      <ol className={styles.list} aria-label="Getting ready">
        <Item isDone={isReady} title="Preparation">
          {isReady
            ? 'Ready'
            : !prep
              ? 'About three minutes to write'
              : prep.status === 'failed'
                ? 'Did not finish'
                : 'Being written now'}
        </Item>
        {isReady ? (
          <SaidOf storeKey={keyOf(prep.id, prep.writtenAt, 'said')} />
        ) : (
          <Item isDone={false} title="Questions said aloud">
            After the preparation
          </Item>
        )}
        <Item isDone={practised > 0} title="Practice interview">
          {practised === 0 ? 'Not yet' : practised === 1 ? 'Done once' : `Done ${practised} times`}
        </Item>
      </ol>
    </section>
  );
}
