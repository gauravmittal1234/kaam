import Link from 'next/link';
import { Icon } from '@/components/ui';
import { TOPIC_LABEL } from '../constants';
import type { OpenGroupList } from '../groups';
import { JoinButton } from './GroupControls';
import { GroupMark, sizeOf } from './Look';
import styles from './room.module.css';

/** Open groups to join on the spot: what each is for, and never anything written in it. */
export function OpenGroupRows({ groups }: { groups: OpenGroupList['items'] }) {
  return (
    <ul className={styles.rows} aria-label="Open groups">
      {groups.map((group) => (
        <li key={group.groupId} data-testid="open-group">
          <GroupMark name={group.name} topics={group.topics} />
          <div>
            <Link href={`/groups/${group.groupId}`}>{group.name}</Link>
            {group.description ? <p>{group.description}</p> : null}
            <small>
              {sizeOf(group.memberCount)}
              {group.topics.length > 0
                ? ` · ${group.topics.map((topic) => TOPIC_LABEL[topic] ?? topic).join(', ')}`
                : ''}
            </small>
          </div>
          {group.isMember ? (
            <span className={styles.in}>
              <Icon name="check" size="sm" />
              You are in
            </span>
          ) : (
            <JoinButton groupId={group.groupId} name={group.name} inList />
          )}
        </li>
      ))}
    </ul>
  );
}
