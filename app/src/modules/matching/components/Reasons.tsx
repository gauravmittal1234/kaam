import { Icon, type IconName } from '@/components/ui';
import type { MatchReason, ReasonKind } from '../types';
import styles from './matches.module.css';

const ICON: Record<ReasonKind, IconName> = {
  fit: 'check',
  gap: 'dash',
  outside: 'alert',
  note: 'info',
};
/** Said aloud before each line, since the icon and colour are not read out. */
const SPOKEN: Record<ReasonKind, string> = {
  fit: 'Fits:',
  gap: 'Missing:',
  outside: 'Outside your preferences:',
  note: 'Not compared:',
};

/** A list of reasons. The text is ours (written by the scoring rules), never the posting's. */
export function ReasonList({
  reasons,
  isBrief,
}: {
  reasons: MatchReason[];
  /** In a list: a line each on a phone, cut short. */
  isBrief?: boolean;
}) {
  if (reasons.length === 0) return null;
  return (
    <ul className={[styles.reasons, isBrief && styles.reasonsBrief].filter(Boolean).join(' ')}>
      {reasons.map((reason) => (
        <li key={`${reason.dimension}:${reason.text}`} data-kind={reason.kind}>
          <Icon name={ICON[reason.kind]} size="sm" />
          <span>
            <span className="visually-hidden">{SPOKEN[reason.kind]} </span>
            {reason.text}
          </span>
        </li>
      ))}
    </ul>
  );
}
