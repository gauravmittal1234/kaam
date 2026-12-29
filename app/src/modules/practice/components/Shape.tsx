import { Icon } from '@/components/ui';
import { QUALITY_ABOUT, QUALITY_LABEL, type Mark, type Row } from '../shape';
import styles from './shape.module.css';

const MARK: Record<'yes' | 'partly' | 'no' | 'none', string> = {
  yes: 'yes',
  partly: 'partly',
  no: 'no',
  none: 'not measured',
};

/**
 * Five things an interviewer looks for, against every question: one filled mark for each answer
 * that had it. Nothing is added up into a score.
 */
export function Shape({ rows, isWaiting }: { rows: Row[]; isWaiting?: boolean }) {
  const count = rows[0]?.marks.length ?? 0;
  return (
    <table className={styles.shape} aria-busy={isWaiting || undefined}>
      <caption className="visually-hidden">What each answer had</caption>
      <thead>
        <tr>
          <td />
          {Array.from({ length: count }, (_, index) => (
            <th key={index} scope="col">
              <span className="visually-hidden">Question </span>
              {index + 1}
            </th>
          ))}
          <td />
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.quality}>
            <th scope="row">
              {QUALITY_LABEL[row.quality]}
              <small>{QUALITY_ABOUT[row.quality]}</small>
            </th>
            {row.marks.map((mark, index) => (
              <td key={index}>
                <MarkDot mark={mark} isWaiting={isWaiting && row.of === 0} />
              </td>
            ))}
            <td className={styles.words} data-is={row.words}>
              {isWaiting && row.of === 0 ? 'Reading' : row.words}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function MarkDot({ mark, isWaiting }: { mark: Mark; isWaiting?: boolean }) {
  return (
    <span className={styles.mark} data-mark={mark ?? 'none'} data-waiting={isWaiting || undefined}>
      {mark === 'yes' ? <Icon name="check" size="sm" /> : null}
      <span className="visually-hidden">{MARK[mark ?? 'none']}</span>
    </span>
  );
}
