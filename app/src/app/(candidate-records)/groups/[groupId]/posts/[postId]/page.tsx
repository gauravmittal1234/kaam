import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BackLink, ButtonLink, Card, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { isAppError } from '@/lib/errors';
import {
  canModerate,
  getGroupProfile,
  getPost,
  markGroupRead,
  type PostDetail,
} from '@/modules/groups';
import {
  CommentItem,
  Composer,
  groupStyles as styles,
  PostCard,
} from '@/modules/groups/components';
import { idFrom } from '../../../ids';

export const metadata: Metadata = { title: 'Post', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function PostPage({
  params,
  searchParams,
}: {
  params: Promise<{ groupId: string; postId: string }>;
  searchParams: Promise<{ before?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const raw = await params;
  const groupId = idFrom(raw.groupId);
  const postId = idFrom(raw.postId);
  // Only a comment's number may arrive in the address.
  const before = (await searchParams).before;
  const beforeCommentId = typeof before === 'string' ? idFrom(before) : null;
  let detail: PostDetail | null = null;
  if (groupId && postId) {
    try {
      detail = await getPost(user.id, postId, { beforeCommentId });
    } catch (error) {
      if (!isAppError(error) || error.code !== 'not_found') throw error;
    }
  }
  // A post in another group does not open under this group's address.
  if (!detail || detail.group.groupId !== groupId) notFound();
  await markGroupRead(user.id, detail.group.groupId);
  const moderates = canModerate(detail.group.role);
  const href = `/groups/${detail.group.groupId}/posts/${detail.post.postId}`;
  const { displayName } = await getGroupProfile(user.id);
  const count = detail.post.commentCount;
  return (
    <Stack className={styles.narrow}>
      <BackLink href={`/groups/${detail.group.groupId}`} label={detail.group.name} />
      <Card className={styles.thread}>
        <h1 className="visually-hidden">
          {detail.post.isYours ? 'Your post' : `${detail.post.authorName}’s post`}
        </h1>
        <div className={styles.postAlone}>
          <PostCard post={detail.post} canModerate={moderates} linkToPost={false} />
        </div>
        <section className={styles.replies}>
          <h2>
            {count === 0 ? 'No comments yet' : `${count} ${count === 1 ? 'comment' : 'comments'}`}
          </h2>
          {detail.earlierBeforeId || beforeCommentId ? (
            <div className={styles.row}>
              {detail.earlierBeforeId ? (
                <ButtonLink href={`${href}?before=${detail.earlierBeforeId}`} size="sm">
                  Show earlier comments
                </ButtonLink>
              ) : null}
              {beforeCommentId ? (
                <ButtonLink href={href} size="sm">
                  Show the newest
                </ButtonLink>
              ) : null}
            </div>
          ) : null}
          {detail.comments.length > 0 ? (
            <ul className={styles.comments} aria-label="Comments, oldest first">
              {detail.comments.map((comment) => (
                <li key={comment.commentId}>
                  <CommentItem comment={comment} canModerate={moderates} />
                </li>
              ))}
            </ul>
          ) : null}
        </section>
        <div className={styles.pinned}>
          <Composer target={{ kind: 'comment', postId: detail.post.postId }} name={displayName} />
        </div>
      </Card>
    </Stack>
  );
}
