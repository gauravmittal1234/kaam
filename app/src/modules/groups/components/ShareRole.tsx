'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SelectField } from '@/components/ui';
import { Composer } from './Composer';
import styles from './groups.module.css';

/** Pick one of your groups and post a link to the role, with a few words if you like. */
export function ShareRole({
  role,
  groups,
}: {
  role: { roleId: number; title: string; companyName: string };
  groups: { groupId: number; name: string }[];
}) {
  const router = useRouter();
  const [groupId, setGroupId] = useState(groups[0]?.groupId ?? 0);
  return (
    <div className={styles.form}>
      <div className={styles.shared} data-testid="share-role">
        <span>You are sharing</span>
        <strong>{role.title}</strong>
        <span>{role.companyName}</span>
      </div>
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
