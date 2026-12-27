import { Popover } from '@/components/ui';
import { getConfig } from '@/lib/config';
import styles from './groups.module.css';

/**
 * How groups are kept safe and who to complain to, behind one link on each page. The Grievance
 * Officer comes from configuration. It must be set before anybody outside the invited testers
 * can join.
 */
export function GrievanceNote() {
  const officer = getConfig().grievanceOfficer;
  return (
    <div className={styles.safety} data-testid="grievance-note">
      <Popover label="Safety and complaints" icon="shield" title="Keeping groups safe">
        <p>
          Use Report on any post, comment or member. The group’s owner and moderators see reports,
          and so does Rolish. Complaints are acknowledged within 24 hours.
        </p>
        <p>
          Removed posts are kept out of view for 180 days, as the law requires, and then erased.
        </p>
        {officer ? (
          <p data-testid="grievance-officer">
            Grievance Officer: {officer.name},{' '}
            <a href={`mailto:${officer.email}`}>{officer.email}</a>
          </p>
        ) : null}
      </Popover>
    </div>
  );
}
