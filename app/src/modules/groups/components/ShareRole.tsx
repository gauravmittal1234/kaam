'use client';

import { useRouter } from 'next/navigation';
import { useState, type ComponentProps } from 'react';
import { JobCard } from '@/components/job-card';
import { Avatar, Icon, SelectField } from '@/components/ui';
import type { GroupTopic } from '../constants';
import { Composer } from './Composer';
import { GroupMark, sizeOf } from './Look';
import styles from './groups.module.css';

interface GroupChoice {
  groupId: number;
  name: string;
  topics: GroupTopic[];
  memberCount: number;
}

/** The group it goes to and a few words if you like, beside the post as members will see it. */
export function ShareRole({
  role,
  groups,
  you,
}: {
  role: {
    roleId: number;
    title: string;
    companyName: string;
    logo?: string | null;
    place: string | null;
    /** What the posting itself says. */
    pay: ComponentProps<typeof JobCard>['pay'];
  };
  groups: GroupChoice[];
  /** The caller's name in groups. */
  you: string;
}) {
  const router = useRouter();
  const [groupId, setGroupId] = useState(groups[0]?.groupId ?? 0);
  const [text, setText] = useState('');
  const group = groups.find((one) => one.groupId === groupId);
  return (
    <div className={styles.shareBody}>
      <div className={styles.shareForm}>
        <fieldset className={styles.pickGroup}>
          <legend>Which group?</legend>
          {groups.map((one) => (
            <label key={one.groupId}>
              <input
                type="radio"
                name="share-group"
                checked={one.groupId === groupId}
                onChange={() => setGroupId(one.groupId)}
              />
              <GroupMark name={one.name} topics={one.topics} />
              <span>
                <strong>{one.name}</strong>
                {sizeOf(one.memberCount)}
              </span>
              <Icon name="check" size="sm" />
            </label>
          ))}
        </fieldset>
        <Composer
          target={{ kind: 'post', groupId, sharedRoleId: role.roleId }}
          onText={setText}
          onDone={() => router.push(`/groups/${groupId}`)}
        />
      </div>
      <section className={styles.shareSee} aria-labelledby="share-see">
        <h2 id="share-see">What members will see</h2>
        <div className={styles.sharePost}>
          <div className={styles.postHead}>
            <Avatar name={you} />
            <div className={styles.byline}>
              <p>
                <strong>{you}</strong>
              </p>
              <p>{group?.name}</p>
            </div>
          </div>
          {text.trim() ? <p className={styles.text}>{text.trim()}</p> : null}
          <JobCard
            as="div"
            look="card"
            level={null}
            data-testid="share-role"
            company={role.companyName}
            logo={role.logo}
            title={role.title}
            place={role.place}
            pay={role.pay}
          />
        </div>
      </section>
    </div>
  );
}

/** Write a post from the groups home: pick which of your groups it goes to. */
export function PostToGroup({
  groups,
  name,
}: {
  groups: { groupId: number; name: string }[];
  name: string;
}) {
  const [groupId, setGroupId] = useState(groups[0]?.groupId ?? 0);
  return (
    <div className={styles.postTo}>
      {/* The words typed stay when another group is picked. */}
      <Composer target={{ kind: 'post', groupId }} name={name} />
      {groups.length > 1 ? (
        <SelectField
          name="post-group"
          label="Post in"
          className={styles.postIn}
          value={groupId}
          onChange={(event) => setGroupId(Number(event.target.value))}
        >
          {groups.map((group) => (
            <option key={group.groupId} value={group.groupId}>
              {group.name}
            </option>
          ))}
        </SelectField>
      ) : (
        <p className={styles.small}>Goes to {groups[0]?.name}</p>
      )}
    </div>
  );
}
