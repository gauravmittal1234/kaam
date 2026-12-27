'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { JobCard } from '@/components/job-card';
import { SelectField } from '@/components/ui';
import { Composer } from './Composer';
import styles from './groups.module.css';

/** Pick one of your groups and post a link to the role, with a few words if you like. */
export function ShareRole({
  role,
  groups,
}: {
  role: { roleId: number; title: string; companyName: string; logo?: string | null };
  groups: { groupId: number; name: string }[];
}) {
  const router = useRouter();
  const [groupId, setGroupId] = useState(groups[0]?.groupId ?? 0);
  return (
    <div className={styles.form}>
      <JobCard
        as="div"
        look="inset"
        level={null}
        data-testid="share-role"
        company={role.companyName}
        logo={role.logo}
        title={role.title}
      />
      <SelectField
        name="share-group"
        label="Group"
        value={groupId}
        onChange={(event) => setGroupId(Number(event.target.value))}
      >
        {groups.map((group) => (
          <option key={group.groupId} value={group.groupId}>
            {group.name}
          </option>
        ))}
      </SelectField>
      <Composer
        key={groupId}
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
    <div className={styles.stackSmall}>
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
      {/* The words typed stay when another group is picked. */}
      <Composer target={{ kind: 'post', groupId }} name={name} />
    </div>
  );
}
