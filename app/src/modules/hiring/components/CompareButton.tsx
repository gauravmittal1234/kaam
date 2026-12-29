'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Avatar, Button, Dialog, Icon, SelectField } from '@/components/ui';
import { compareHref, FEWEST_COMPARED, MOST_COMPARED } from '../compare-rules';
import styles from './compare.module.css';

export interface ComparePick {
  applicationId: number;
  roleId: number;
  roleTitle: string;
  name: string;
  idea: string;
}

/** Choose two to four people of one role to read side by side. */
export function CompareButton({ people }: { people: ComparePick[] }) {
  const router = useRouter();
  const roles = [...new Map(people.map((each) => [each.roleId, each.roleTitle]))].filter(
    ([roleId]) => people.filter((each) => each.roleId === roleId).length >= FEWEST_COMPARED,
  );
  const [isOpen, setOpen] = useState(false);
  const [chosenRole, setRole] = useState<number | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const roleId = roles.some(([id]) => id === chosenRole) ? chosenRole : (roles[0]?.[0] ?? null);
  if (roleId === null) return null;
  const isFull = picked.length >= MOST_COMPARED;
  return (
    <>
      <Button size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Compare
      </Button>
      <Dialog
        title="Compare applicants"
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        actions={
          <Button
            variant="primary"
            disabled={picked.length < FEWEST_COMPARED}
            onClick={() => {
              setOpen(false);
              router.push(compareHref(picked));
            }}
          >
            {picked.length < FEWEST_COMPARED
              ? 'Pick two to four people'
              : `Compare ${picked.length} people`}
          </Button>
        }
      >
        <div className={styles.pick}>
          {roles.length > 1 ? (
            <SelectField
              label="Role"
              name="compare-role"
              value={roleId}
              onChange={(event) => {
                setRole(Number(event.target.value));
                setPicked([]);
              }}
            >
              {roles.map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </SelectField>
          ) : null}
          <ul data-testid="compare-pick">
            {people
              .filter((each) => each.roleId === roleId)
              .map(({ applicationId, name, idea }) => {
                const isOn = picked.includes(applicationId);
                return (
                  <li key={applicationId}>
                    <label>
                      <input
                        type="checkbox"
                        checked={isOn}
                        disabled={!isOn && isFull}
                        onChange={() =>
                          setPicked(
                            isOn
                              ? picked.filter((id) => id !== applicationId)
                              : [...picked, applicationId],
                          )
                        }
                      />
                      <Avatar name={name} size="sm" />
                      <span>
                        <b>{name}</b>
                        <span>{idea}</span>
                      </span>
                      {isOn ? <Icon name="check" size="sm" /> : null}
                    </label>
                  </li>
                );
              })}
          </ul>
        </div>
      </Dialog>
    </>
  );
}
