import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ButtonLink, Card, CardHeader } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { isAppError } from '@/lib/errors';
import { canModerate, getPost, markGroupRead, type PostDetail } from '@/modules/groups';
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
  const total = detail.post.commentCount;
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title={detail.group.name}
          subtitle="A post in this group. Only members can read it."
          actions={
            <ButtonLink href={`/groups/${detail.group.groupId}`} variant="quiet" size="sm">
              Back to the group
            </ButtonLink>
          }
        />
        <div className={styles.section}>
          <PostCard post={detail.post} canModerate={moderates} linkToPost={false} />
        </div>
      </Card>
      <Card>
        <CardHeader
          title={total === 0 ? 'Comments' : `${total} ${total === 1 ? 'comment' : 'comments'}`}
          subtitle={
            beforeCommentId
              ? 'Earlier comments, oldest first.'
              : detail.earlierBeforeId
                ? `The newest ${detail.comments.length}, oldest first.`
                : undefined
          }
          actions={
            beforeCommentId ? (
              <ButtonLink href={href} variant="quiet" size="sm">
                Show the newest
              </ButtonLink>
            ) : null
          }
        />
        {detail.earlierBeforeId ? (
          <div className={styles.section}>
            <ButtonLink href={`${href}?before=${detail.earlierBeforeId}`} variant="quiet" size="sm">
              Show earlier comments
            </ButtonLink>
          </div>
        ) : null}
        {detail.comments.length > 0 ? (
          <ul className={styles.list} aria-label="Comments">
            {detail.comments.map((comment) => (
              <li key={comment.commentId}>
                <CommentItem comment={comment} canModerate={moderates} />
              </li>
            ))}
          </ul>
        ) : null}
        <div className={styles.section}>
          <Composer target={{ kind: 'comment', postId: detail.post.postId }} />
        </div>
      </Card>
    </div>
  );
}
