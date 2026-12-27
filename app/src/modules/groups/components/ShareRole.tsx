'use client';

import { useRouter } from 'next/navigation';
import { useState, type ComponentProps } from 'react';
import { JobCard } from '@/components/job-card';
import { Icon, SelectField } from '@/components/ui';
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

/** The job, the group it goes to, a few words if you like, and send. */
export function ShareRole({
  role,
  groups,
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
}) {
  const router = useRouter();
  const [groupId, setGroupId] = useState(groups[0]?.groupId ?? 0);
  return (
    <div className={styles.shareBody}>
      <fieldset className={styles.pickGroup}>
        <legend>Which group?</legend>
        {groups.map((group) => (
          <label key={group.groupId}>
            <input
              type="radio"
              name="share-group"
              checked={group.groupId === groupId}
              onChange={() => setGroupId(group.groupId)}
            />
            <GroupMark name={group.name} topics={group.topics} />
            <span>
              <strong>{group.name}</strong>
              {sizeOf(group.memberCount)}
            </span>
            <Icon name="check" size="sm" />
          </label>
        ))}
      </fieldset>
      <JobCard
        as="div"
        look="inset"
        level={null}
        data-testid="share-role"
        company={role.companyName}
        logo={role.logo}
        title={role.title}
        place={role.place}
        pay={role.pay}
        foot="In the group it shows the job, the company and a link to its posting."
      />
      <Composer
        target={{ kind: 'post', groupId, sharedRoleId: role.roleId }}
        onDone={() => router.push(`/groups/${groupId}`)}
      />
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
