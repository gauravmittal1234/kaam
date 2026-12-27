'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { createGroupAction, updateGroupAction } from '@/app/actions/groups';
import { Button, Field, TextAreaField } from '@/components/ui';
import {
  GROUP_DESCRIPTION_MAX,
  GROUP_NAME_MAX,
  GROUP_TOPICS,
  GROUP_TOPICS_MAX,
  TOPIC_LABEL,
  type GroupTopic,
  type JoinMode,
} from '../constants';
import styles from './groups.module.css';

interface Values {
  name: string;
  description: string;
  topics: GroupTopic[];
  joinMode: JoinMode;
}

/** Create a group, or (for its owner) change one. */
export function GroupForm({ groupId, initial }: { groupId?: number; initial?: Values }) {
  const router = useRouter();
  const [values, setValues] = useState<Values>(
    initial ?? { name: '', description: '', topics: [], joinMode: 'invite' },
  );
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const set = (patch: Partial<Values>) => {
    setValues((now) => ({ ...now, ...patch }));
    setSaved(false);
  };
  const toggle = (topic: GroupTopic) =>
    set({
      topics: values.topics.includes(topic)
        ? values.topics.filter((value) => value !== topic)
        : [...values.topics, topic],
    });

  const save = () =>
    startTransition(async () => {
      setError(null);
      if (groupId === undefined) {
        const result = await createGroupAction(values);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        router.push(`/groups/${result.groupId}`);
        return;
      }
      const result = await updateGroupAction(groupId, values);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSaved(true);
      router.refresh();
    });

  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <Field
        name="name"
        label="Group name"
        maxLength={GROUP_NAME_MAX}
        value={values.name}
        onChange={(event) => set({ name: event.target.value })}
        autoComplete="off"
        required
      />
      <TextAreaField
        name="description"
        label="What is it for? (optional)"
        rows={3}
        maxLength={GROUP_DESCRIPTION_MAX}
        value={values.description}
        onChange={(event) => set({ description: event.target.value })}
      />
      <fieldset className={styles.choices}>
        <legend>Topics (up to {GROUP_TOPICS_MAX})</legend>
        <div className={styles.topics}>
          {GROUP_TOPICS.map((topic) => (
            <label key={topic} className={styles.chip}>
              <input
                type="checkbox"
                checked={values.topics.includes(topic)}
                disabled={
                  !values.topics.includes(topic) && values.topics.length >= GROUP_TOPICS_MAX
                }
                onChange={() => toggle(topic)}
              />
              <span>{TOPIC_LABEL[topic]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className={styles.choices}>
        <legend>Who can join</legend>
        <label className={styles.option}>
          <input
            type="radio"
            name="joinMode"
            checked={values.joinMode === 'invite'}
            onChange={() => set({ joinMode: 'invite' })}
          />
          <span>
            <b>Invite only.</b> People join with a link you send them.
          </span>
        </label>
        <label className={styles.option}>
          <input
            type="radio"
            name="joinMode"
            checked={values.joinMode === 'open'}
            onChange={() => set({ joinMode: 'open' })}
          />
          <span>
            <b>Open.</b> Any candidate on Rolish can find it and join.
          </span>
        </label>
      </fieldset>
      <p className={styles.small}>
        Only candidates can be in groups. Hiring teams cannot see groups, posts or members.
      </p>
      <div className={styles.row}>
        <Button
          type="submit"
          variant={groupId ? 'outline' : 'primary'}
          busy={pending}
          disabled={!values.name.trim()}
        >
          {groupId === undefined ? 'Create group' : 'Save changes'}
        </Button>
        <span role="status" className={styles.small}>
          {saved ? 'Saved.' : ''}
        </span>
      </div>
      <p role="alert" className={styles.formError} hidden={!error}>
        {error}
      </p>
    </form>
  );
}
