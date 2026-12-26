'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
  blockMemberAction,
  deleteCommentAction,
  deletePostAction,
  removeCommentAction,
  removePostAction,
} from '@/app/actions/groups';
import { Button } from '@/components/ui';
import { formatDayTime } from '../format';
import type { CommentView, PostView } from '../posts';
import { Composer } from './Composer';
import { PostText } from './PostText';
import { ReportForm } from './ReportForm';
import styles from './groups.module.css';

type Panel = 'edit' | 'report' | 'delete' | 'remove' | null;

function useAct(after?: () => void) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const act = (work: () => Promise<{ ok: boolean; error?: string }>) =>
    startTransition(async () => {
      const result = await work();
      if (!result.ok) {
        setError(result.error ?? 'That did not work. Try again.');
        return;
      }
      setError(null);
      after?.();
      router.refresh();
    });
  return { act, error, pending };
}

/** Delete (your own) or remove (as a moderator), asked once more before it happens. */
function Confirm({
  question,
  yes,
  pending,
  onYes,
  onNo,
}: {
  question: string;
  yes: string;
  pending: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <div className={styles.panel}>
      <span className={styles.small}>{question}</span>
      <div className={styles.row}>
        <Button size="sm" className={styles.danger} busy={pending} onClick={onYes}>
          {yes}
        </Button>
        <Button size="sm" variant="quiet" onClick={onNo}>
          Keep it
        </Button>
      </div>
    </div>
  );
}

/** Hide, or show again, everything this person writes. It works after they have left the group. */
function BlockButton({
  groupId,
  author,
  pending,
  act,
}: {
  groupId: number;
  author: { authorMemberId: number | null; authorName: string; isHidden: boolean };
  pending: boolean;
  act: (work: () => Promise<{ ok: boolean; error?: string }>) => void;
}) {
  if (author.authorMemberId === null) return null;
  return (
    <Button
      size="sm"
      variant="ghost"
      busy={pending}
      onClick={() => act(() => blockMemberAction(groupId, author.authorMemberId, !author.isHidden))}
    >
      {author.isHidden ? 'Unblock' : 'Block'}
      <span className="visually-hidden"> {author.authorName}</span>
    </Button>
  );
}

/** One post, as a member of its group sees it. */
export function PostCard({
  post,
  canModerate,
  showGroup = false,
  linkToPost = true,
  onGone,
}: {
  post: PostView;
  canModerate: boolean;
  /** On the groups home, say which group a post is in. */
  showGroup?: boolean;
  linkToPost?: boolean;
  onGone?: () => void;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const { act, error, pending } = useAct(() => {
    setPanel(null);
    onGone?.();
  });
  const href = `/groups/${post.groupId}/posts/${post.postId}`;
  const comments =
    post.commentCount === 0
      ? 'Comment'
      : `${post.commentCount} ${post.commentCount === 1 ? 'comment' : 'comments'}`;

  return (
    <article className={styles.post} data-testid="group-post">
      <div className={styles.byline}>
        <strong>{post.authorName}</strong>
        {post.isYours ? <span>(you)</span> : null}
        {showGroup ? (
          <span>
            in <Link href={`/groups/${post.groupId}`}>{post.groupName}</Link>
          </span>
        ) : null}
        <span>{formatDayTime(post.createdAt)}</span>
        {post.editedAt ? <span>· edited</span> : null}
      </div>
      {post.isHidden ? (
        <p className={styles.hidden}>You blocked this member, so their post is hidden.</p>
      ) : panel === 'edit' ? (
        <Composer
          target={{ kind: 'edit', postId: post.postId, initial: post.body ?? '' }}
          onDone={() => setPanel(null)}
          onCancel={() => setPanel(null)}
        />
      ) : (
        <>
          {post.body ? <PostText text={post.body} /> : null}
          {post.sharedRole ? (
            <div className={styles.shared} data-testid="shared-role">
              <span>Shared a role</span>
              <Link href={`/matches/${post.sharedRole.roleId}`}>{post.sharedRole.title}</Link>
              <span>
                {post.sharedRole.companyName}
                {post.sharedRole.isOpen ? '' : ' · no longer open'}
              </span>
              <span>
                It opens only if the role is in your own matches.
                {post.sharedRole.postingUrl ? (
                  <>
                    {' '}
                    <a
                      href={post.sharedRole.postingUrl}
                      target="_blank"
                      rel="noopener noreferrer nofollow ugc"
                      referrerPolicy="no-referrer"
                    >
                      See the company’s posting
                      <span className="visually-hidden"> (opens in a new tab)</span>
                    </a>
                  </>
                ) : null}
              </span>
            </div>
          ) : null}
        </>
      )}
      <div className={styles.actions}>
        {linkToPost ? (
          <Link className={styles.small} href={href} data-testid="open-post">
            {comments}
          </Link>
        ) : null}
        {post.isYours && panel !== 'edit' ? (
          <>
            <Button size="sm" variant="ghost" onClick={() => setPanel('edit')}>
              Edit
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPanel('delete')}>
              Delete
            </Button>
          </>
        ) : null}
        {!post.isYours ? (
          <Button size="sm" variant="ghost" onClick={() => setPanel('report')}>
            Report
          </Button>
        ) : null}
        {!post.isYours ? (
          <BlockButton groupId={post.groupId} author={post} pending={pending} act={act} />
        ) : null}
        {canModerate && !post.isYours ? (
          <Button size="sm" variant="ghost" onClick={() => setPanel('remove')}>
            Remove
          </Button>
        ) : null}
      </div>
      {panel === 'report' ? (
        <ReportForm kind="post" id={post.postId} onClose={() => setPanel(null)} />
      ) : null}
      {panel === 'delete' ? (
        <Confirm
          question="Delete your post and the comments under it? This cannot be undone."
          yes="Yes, delete"
          pending={pending}
          onYes={() => act(() => deletePostAction(post.postId))}
          onNo={() => setPanel(null)}
        />
      ) : null}
      {panel === 'remove' ? (
        <Confirm
          question="Remove this post from the group, with the comments under it?"
          yes="Yes, remove"
          pending={pending}
          onYes={() => act(() => removePostAction(post.postId))}
          onNo={() => setPanel(null)}
        />
      ) : null}
      <p role="alert" className={styles.formError} hidden={!error}>
        {error}
      </p>
    </article>
  );
}

export function CommentItem({
  comment,
  canModerate,
}: {
  comment: CommentView;
  canModerate: boolean;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const { act, error, pending } = useAct(() => setPanel(null));
  return (
    <div className={styles.post} data-testid="group-comment">
      <div className={styles.byline}>
        <strong>{comment.authorName}</strong>
        {comment.isYours ? <span>(you)</span> : null}
        <span>{formatDayTime(comment.createdAt)}</span>
      </div>
      {comment.isHidden || comment.body === null ? (
        <p className={styles.hidden}>You blocked this member, so their comment is hidden.</p>
      ) : (
        <PostText text={comment.body} />
      )}
      <div className={styles.actions}>
        {comment.isYours ? (
          <Button size="sm" variant="ghost" onClick={() => setPanel('delete')}>
            Delete
          </Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setPanel('report')}>
            Report
            <span className="visually-hidden"> this comment</span>
          </Button>
        )}
        {!comment.isYours ? (
          <BlockButton groupId={comment.groupId} author={comment} pending={pending} act={act} />
        ) : null}
        {canModerate && !comment.isYours ? (
          <Button size="sm" variant="ghost" onClick={() => setPanel('remove')}>
            Remove
            <span className="visually-hidden"> this comment</span>
          </Button>
        ) : null}
      </div>
      {panel === 'report' ? (
        <ReportForm kind="comment" id={comment.commentId} onClose={() => setPanel(null)} />
      ) : null}
      {panel === 'delete' ? (
        <Confirm
          question="Delete your comment? This cannot be undone."
          yes="Yes, delete"
          pending={pending}
          onYes={() => act(() => deleteCommentAction(comment.commentId))}
          onNo={() => setPanel(null)}
        />
      ) : null}
      {panel === 'remove' ? (
        <Confirm
          question="Remove this comment from the group?"
          yes="Yes, remove"
          pending={pending}
          onYes={() => act(() => removeCommentAction(comment.commentId))}
          onNo={() => setPanel(null)}
        />
      ) : null}
      <p role="alert" className={styles.formError} hidden={!error}>
        {error}
      </p>
    </div>
  );
}
