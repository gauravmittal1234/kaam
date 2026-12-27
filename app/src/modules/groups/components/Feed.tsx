'use client';

import { useState, useTransition } from 'react';
import { loadOlderPostsAction } from '@/app/actions/groups';
import { reach } from '@/components/forms';
import { Button } from '@/components/ui';
import type { PostPage, PostView } from '../posts';
import { PostCard } from './PostCard';
import styles from './groups.module.css';

/**
 * A list of posts, newest first, with "Show older posts". `groupId` null is the groups
 * home: recent posts across the caller's groups. The first page comes from the server
 * and is replaced whenever the page refreshes; older pages are added below it.
 */
export function Feed({
  groupId,
  first,
  canModerate,
}: {
  groupId: number | null;
  first: PostPage;
  canModerate: boolean;
}) {
  const [older, setOlder] = useState<PostView[]>([]);
  const [next, setNext] = useState<number | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const cursor = next === undefined ? first.nextBeforeId : next;
  const seen = new Set(first.posts.map((post) => post.postId));
  const posts = [...first.posts, ...older.filter((post) => !seen.has(post.postId))];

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
      <ul className={styles.feed} aria-label="Posts">
        {posts.map((post) => (
          <li key={post.postId}>
            <PostCard
              post={post}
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
