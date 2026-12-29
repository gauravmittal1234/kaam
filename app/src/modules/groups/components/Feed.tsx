'use client';

import { useState, useTransition } from 'react';
import { loadOlderPostsAction } from '@/app/actions/groups';
import { reach } from '@/components/forms';
import { Button, Segmented } from '@/components/ui';
import { isWaiting, kindOf } from '../kinds';
import type { PostPage, PostView } from '../posts';
import { PostCard } from './PostCard';
import styles from './groups.module.css';
import room from './room.module.css';

/** With fewer posts than this all of them are seen at once: nothing to sort, nothing to lift. */
const SORT_FROM = 4;
type Lens = 'all' | 'question' | 'job';

/**
 * A list of posts, newest first, with "Show older posts". `groupId` null is the groups
 * home: recent posts across the caller's groups. The first page comes from the server
 * and is replaced whenever the page refreshes; older pages are added below it.
 */
export function Feed({
  groupId,
  first,
  canModerate,
  name,
}: {
  groupId: number | null;
  first: PostPage;
  canModerate: boolean;
  /** The reader's name in groups, for the picture beside an answer. */
  name?: string;
}) {
  const [lens, setLens] = useState<Lens>('all');
  const [older, setOlder] = useState<PostView[]>([]);
  const [next, setNext] = useState<number | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const cursor = next === undefined ? first.nextBeforeId : next;
  const seen = new Set(first.posts.map((post) => post.postId));
  const posts = [...first.posts, ...older.filter((post) => !seen.has(post.postId))];

  const isMany = posts.length >= SORT_FROM;
  const has = (kind: Lens) => posts.some((post) => kindOf(post) === kind);
  const lenses = [
    { value: 'all' as const, label: 'Everything' },
    ...(has('question') ? [{ value: 'question' as const, label: 'Questions' }] : []),
    ...(has('job') ? [{ value: 'job' as const, label: 'Jobs' }] : []),
  ];
  // The newest question nobody has answered comes first: it is where a member can help.
  const waiting = isMany && lens !== 'job' ? posts.find(isWaiting) : undefined;
  const rest = posts.filter(
    (post) => post !== waiting && (lens === 'all' || kindOf(post) === lens),
  );
  const shown = waiting ? [waiting, ...rest] : rest;

  const more = () =>
    startTransition(async () => {
      const result = await reach(() => loadOlderPostsAction(groupId, cursor));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      setOlder((now) => [...now, ...result.page.posts]);
      setNext(result.page.nextBeforeId);
    });

  return (
    <>
      {isMany && lenses.length > 1 ? (
        <div className={room.lens}>
          <Segmented label="Show" options={lenses} current={lens} onChange={setLens} />
        </div>
      ) : null}
      <ul className={styles.feed} aria-label="Posts">
        {shown.map((post) => (
          <li key={post.postId} data-waiting={post === waiting || undefined}>
            {post === waiting ? <p className={room.waits}>Nobody has answered yet</p> : null}
            <PostCard
              post={post}
              answerAs={name}
              isAnswering={post === waiting}
              canModerate={canModerate}
              showGroup={groupId === null}
              onGone={() => setOlder((now) => now.filter((item) => item.postId !== post.postId))}
            />
          </li>
        ))}
      </ul>
      {cursor !== null ? (
        <div className={styles.older}>
          <div>
            <Button busy={pending} onClick={more}>
              Show older posts
            </Button>
          </div>
          <p role="alert" className={styles.formError} hidden={!error}>
            {error}
          </p>
        </div>
      ) : null}
    </>
  );
}
