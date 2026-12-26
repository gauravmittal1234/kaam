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
}: {
  params: Promise<{ groupId: string; postId: string }>;
}) {
  const user = await requirePageUser('candidate');
  const raw = await params;
  const groupId = idFrom(raw.groupId);
  const postId = idFrom(raw.postId);
  let detail: PostDetail | null = null;
  if (groupId && postId) {
    try {
      detail = await getPost(user.id, postId);
    } catch (error) {
      if (!isAppError(error) || error.code !== 'not_found') throw error;
    }
  }
  // A post in another group does not open under this group's address.
  if (!detail || detail.group.groupId !== groupId) notFound();
  await markGroupRead(user.id, detail.group.groupId);
  const moderates = canModerate(detail.group.role);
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
          title={
            detail.comments.length === 0
              ? 'Comments'
              : `${detail.comments.length} ${detail.comments.length === 1 ? 'comment' : 'comments'}`
          }
        />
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
