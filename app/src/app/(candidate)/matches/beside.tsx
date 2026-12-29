import { Badge, Skeleton } from '@/components/ui';
import { jobStyles as styles } from '@/modules/matching/components';
import { stageName, type TrackerItem } from '@/modules/outreach';
import { STAGE_TONE } from '@/modules/outreach/format';

/** How far the candidate has got with a job, on its card. */
export function pitchFlag(item: TrackerItem | undefined) {
  if (!item) return null;
  const { stage } = item;
  if (stage === 'drafted') return <Badge tone="indigo">Pitch drafted</Badge>;
  if (stage === 'approved') return <Badge tone="indigo">Ready to send</Badge>;
  if (stage === 'sent') return <Badge tone="indigo">{item.team ? 'Applied' : 'Pitch sent'}</Badge>;
  return <Badge tone={STAGE_TONE[stage]}>{stageName(item)}</Badge>;
}

/** In the place of the job beside the list, until it is there. */
export function PaneLoading() {
  return (
    <div className={styles.paneLoading} role="status">
      <span className="visually-hidden">Loading the job</span>
      <Skeleton />
    </div>
  );
}
