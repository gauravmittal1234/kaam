import { getConfig } from '@/lib/config';
import styles from './groups.module.css';

/**
 * How groups are kept safe and who to complain to. The Grievance Officer comes from
 * configuration; until the founder names one the screen says so plainly.
 */
export function GrievanceNote() {
  const officer = getConfig().grievanceOfficer;
  return (
    <div className={styles.section} data-testid="grievance-note">
      <h3>Keeping groups safe</h3>
      <p className={styles.small}>
        Use Report on any post, comment or member. The group’s owner and moderators see reports, and
        so does Rolish. Complaints are acknowledged within 24 hours. Removed posts are kept out of
        view for 180 days, as the law requires, and then erased.
      </p>
      <p className={styles.small} data-testid="grievance-officer">
        Grievance Officer:{' '}
        {officer ? (
          <>
            {officer.name}, <a href={`mailto:${officer.email}`}>{officer.email}</a>
          </>
        ) : (
          'to be named. Until then, use Report inside the group.'
        )}
      </p>
    </div>
  );
}
