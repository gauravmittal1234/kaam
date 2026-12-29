'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Icon } from '@/components/ui';
import { GROUP_NAME_MAX, TOPIC_LABEL, type GroupTopic } from '../constants';
import { TOPIC_ICON } from './Look';
import styles from './room.module.css';

const PAUSE_MS = 250;

/** Search as you type, and topics to press. Both live in the address, so Back works. */
export function FindGroups({
  words,
  topic,
  topics,
}: {
  words: string;
  topic: GroupTopic | null;
  topics: { topic: GroupTopic; count: number }[];
}) {
  const router = useRouter();
  const path = usePathname();
  const [typed, setTyped] = useState(words);
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const go = (nextWords: string, nextTopic: GroupTopic | null) => {
    clearTimeout(timer.current);
    const query = new URLSearchParams();
    if (nextWords.trim()) query.set('q', nextWords.trim());
    if (nextTopic) query.set('topic', nextTopic);
    const text = query.toString();
    startTransition(() => router.replace(text ? `${path}?${text}` : path, { scroll: false }));
  };

  return (
    <form
      role="search"
      className={styles.search}
      data-busy={pending || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        go(typed, topic);
      }}
    >
      <label>
        <Icon name="search" />
        <span className="visually-hidden">Search open groups</span>
        <input
          type="search"
          name="q"
          value={typed}
          maxLength={GROUP_NAME_MAX}
          placeholder="A role, a city, a round you have coming up"
          autoComplete="off"
          onChange={(event) => {
            const next = event.target.value;
            setTyped(next);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => go(next, topic), PAUSE_MS);
          }}
        />
      </label>
      {topics.length > 1 || topic ? (
        <div role="group" aria-label="Topics">
          {topics.map(({ topic: value, count }) => (
            <button
              key={value}
              type="button"
              aria-pressed={topic === value}
              onClick={() => go(typed, topic === value ? null : value)}
            >
              <Icon name={TOPIC_ICON[value]} size="sm" />
              {TOPIC_LABEL[value]}
              <span>{count}</span>
            </button>
          ))}
        </div>
      ) : null}
    </form>
  );
}
