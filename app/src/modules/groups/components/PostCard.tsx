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
import { JobCard } from '@/components/job-card';
import { reach } from '@/components/forms';
import { Avatar, Badge, Button, Dialog, Icon } from '@/components/ui';
import { formatDayTime } from '../format';
import { kindOf } from '../kinds';
import type { CommentView, PostView } from '../posts';
import { Composer } from './Composer';
import { MoreMenu, type MenuItem } from './MoreMenu';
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
      const result = await reach(work);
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
    <Dialog
      isOpen
      isAlert
      size="small"
      onClose={onNo}
      isLocked={pending}
      title={question}
      actions={
        <>
          <Button variant="danger" busy={pending} onClick={onYes}>
            {yes}
          </Button>
          <Button variant="quiet" onClick={onNo}>
            Keep it
          </Button>
        </>
      }
    >
      {null}
    </Dialog>
  );
}

interface Author {
  authorMemberId: number | null;
  authorName: string;
  isHidden: boolean;
  isYours: boolean;
}

/** What a member may do about a post or a comment. Blocking works after its author has left. */
function menuFor(
  groupId: number,
  author: Author,
  {
    act,
    open,
    canModerate,
    canEdit,
  }: {
    act: (work: () => Promise<{ ok: boolean; error?: string }>) => void;
    open: (panel: Panel) => void;
    canModerate: boolean;
    canEdit: boolean;
  },
): MenuItem[] {
  if (author.isYours) {
    return [
      ...(canEdit ? [{ label: 'Edit', onPick: () => open('edit') }] : []),
      { label: 'Delete', onPick: () => open('delete'), isDanger: true },
    ];
  }
  return [
    { label: 'Report', onPick: () => open('report') },
    ...(author.authorMemberId === null || author.isHidden
      ? []
      : [
          {
            label: `Block ${author.authorName}`,
            onPick: () => act(() => blockMemberAction(groupId, author.authorMemberId, true)),
          },
        ]),
    ...(canModerate
      ? [{ label: 'Remove from the group', onPick: () => open('remove'), isDanger: true }]
      : []),
  ];
}

/** What stands where the words of someone you blocked would be. */
function Hidden({
  what,
  groupId,
  author,
  pending,
  act,
}: {
  what: 'post' | 'comment';
  groupId: number;
  author: Author;
  pending: boolean;
  act: (work: () => Promise<{ ok: boolean; error?: string }>) => void;
}) {
  return (
    <div className={styles.hidden}>
      <p>You blocked this member, so their {what} is hidden.</p>
      {author.authorMemberId === null ? null : (
        <Button
          size="sm"
          variant="ghost"
          busy={pending}
          onClick={() => act(() => blockMemberAction(groupId, author.authorMemberId, false))}
        >
          Unblock<span className="visually-hidden"> {author.authorName}</span>
        </Button>
      )}
    </div>
  );
}

/** One post, as a member of its group sees it. */
export function PostCard({
  post,
  canModerate,
  showGroup = false,
  linkToPost = true,
  isAlone = false,
  answerAs,
  isAnswering = false,
  onGone,
}: {
  post: PostView;
  canModerate: boolean;
  /** On the groups home, say which group a post is in. */
  showGroup?: boolean;
  linkToPost?: boolean;
  /** The post a page is about: its words are larger. */
  isAlone?: boolean;
  /** The reader's name in groups. */
  answerAs?: string;
  /** The box to answer in is open from the start. */
  isAnswering?: boolean;
  onGone?: () => void;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const [isWriting, setWriting] = useState(isAnswering);
  const { act, error, pending } = useAct(() => {
    setPanel(null);
    onGone?.();
  });
  const href = `/groups/${post.groupId}/posts/${post.postId}`;
  const comments =
    post.commentCount === 0
      ? 'Open post'
      : `${post.commentCount} ${post.commentCount === 1 ? 'comment' : 'comments'}`;

  return (
    <article className={styles.post} data-alone={isAlone || undefined} data-testid="group-post">
      <div className={styles.postHead}>
        <Avatar name={post.authorName} />
        <div className={styles.byline}>
          <p>
            <strong>{post.authorName}</strong>
            {post.isYours ? ' (you)' : ''}
          </p>
          <p>
            {showGroup ? (
              <>
                <Link href={`/groups/${post.groupId}`}>{post.groupName}</Link> ·{' '}
              </>
            ) : null}
            <time dateTime={new Date(post.createdAt).toISOString()}>
              {formatDayTime(post.createdAt)}
            </time>
            {post.editedAt ? ' · edited' : ''}
          </p>
        </div>
        {panel === 'edit' ? null : (
          <MoreMenu
            about={`the post by ${post.isYours ? 'you' : post.authorName}`}
            items={menuFor(post.groupId, post, {
              act,
              open: setPanel,
              canModerate,
              canEdit: true,
            })}
          />
        )}
      </div>
      {post.isHidden ? (
        <Hidden what="post" groupId={post.groupId} author={post} pending={pending} act={act} />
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
            <JobCard
              as="div"
              look="card"
              level={null}
              data-testid="shared-role"
              company={post.sharedRole.companyName}
              logo={post.sharedRole.logo}
              place={post.sharedRole.place}
              pay={post.sharedRole.pay}
              title={
                <Link href={`/matches/${post.sharedRole.roleId}`}>{post.sharedRole.title}</Link>
              }
              status={post.sharedRole.isOpen ? null : <Badge>No longer open</Badge>}
              foot={
                <>
                  Opens if the role is in your own matches.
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
                </>
              }
            />
          ) : null}
        </>
      )}
      {linkToPost ? (
        <div className={styles.postFoot}>
          <Link href={href} data-testid="open-post">
            <Icon name="chat" size="sm" />
            {comments}
          </Link>
          {post.isHidden || isWriting ? null : (
            <button type="button" onClick={() => setWriting(true)}>
              {kindOf(post) === 'question' && !post.isYours ? 'Answer' : 'Comment'}
              <span className="visually-hidden"> on the post by {post.authorName}</span>
            </button>
          )}
        </div>
      ) : null}
      {linkToPost && isWriting && !post.isHidden ? (
        <Composer
          target={{ kind: 'comment', postId: post.postId }}
          name={answerAs}
          onDone={() => setWriting(false)}
          onCancel={isAnswering ? undefined : () => setWriting(false)}
        />
      ) : null}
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
    <div className={styles.comment} data-testid="group-comment">
      <Avatar name={comment.authorName} size="sm" />
      <div className={styles.commentBody}>
        <div className={styles.postHead}>
          <div className={styles.byline}>
            <p>
              <strong>{comment.authorName}</strong>
              {comment.isYours ? ' (you)' : ''} ·{' '}
              <time dateTime={new Date(comment.createdAt).toISOString()}>
                {formatDayTime(comment.createdAt)}
              </time>
            </p>
          </div>
          <MoreMenu
            about={`the comment by ${comment.isYours ? 'you' : comment.authorName}`}
            items={menuFor(comment.groupId, comment, {
              act,
              open: setPanel,
              canModerate,
              canEdit: false,
            })}
          />
        </div>
        {comment.isHidden || comment.body === null ? (
          <Hidden
            what="comment"
            groupId={comment.groupId}
            author={comment}
            pending={pending}
            act={act}
          />
        ) : (
          <PostText text={comment.body} />
        )}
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
    </div>
  );
}
