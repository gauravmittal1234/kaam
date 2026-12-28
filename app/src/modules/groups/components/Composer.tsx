'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { addCommentAction, createPostAction, editPostAction } from '@/app/actions/groups';
import { reach } from '@/components/forms';
import { Avatar, Button, Icon, TextAreaField } from '@/components/ui';
import { COMMENT_MAX_CHARS, POST_MAX_CHARS, type SensitiveKind } from '../constants';
import styles from './groups.module.css';

const KIND: Record<SensitiveKind, string> = {
  phone: 'a phone number',
  email: 'an email address',
  aadhaar: 'an Aadhaar number',
  pan: 'a PAN',
};

function listOf(kinds: SensitiveKind[]): string {
  const words = kinds.map((kind) => KIND[kind]);
  return words.length <= 1
    ? (words[0] ?? '')
    : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

const PLACEHOLDER = {
  post: 'Share a role or a question',
  comment: 'Add a comment',
  edit: '',
};

type Target =
  | { kind: 'post'; groupId: number; sharedRoleId?: number }
  | { kind: 'comment'; postId: number }
  | { kind: 'edit'; postId: number; initial: string };

/** What every member is reminded of before they post. */
export function PostingReminder() {
  return (
    <p className={styles.reminder} data-testid="posting-reminder">
      Do not post offer letters, salary slips, relieving letters or other people’s personal details.
      Text and links only.
    </p>
  );
}

/**
 * Write a post, a comment or an edit. If the text looks like it holds someone's phone
 * number, email, Aadhaar or PAN, nothing is saved: the writer is told and can post
 * anyway or change it. The check warns; it never blocks.
 */
export function Composer({
  target,
  name,
  onText,
  onDone,
  onCancel,
}: {
  target: Target;
  /** The writer's name in groups, for the picture beside the box. */
  name?: string;
  /** Every change of the words, for a preview beside the box. */
  onText?: (text: string) => void;
  onDone?: (postId: number | null) => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [text, setText] = useState(target.kind === 'edit' ? target.initial : '');
  const [warnings, setWarnings] = useState<SensitiveKind[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const isComment = target.kind === 'comment';
  const max = isComment ? COMMENT_MAX_CHARS : POST_MAX_CHARS;
  const canBeEmpty = target.kind === 'post' && target.sharedRoleId !== undefined;

  const send = (confirmed: boolean) =>
    startTransition(async () => {
      setError(null);
      const input = confirmed ? { body: text, confirmed: true } : { body: text };
      let result;
      let postId: number | null = null;
      if (target.kind === 'post') {
        result = await reach(() =>
          createPostAction(target.groupId, {
            ...input,
            ...(target.sharedRoleId !== undefined ? { sharedRoleId: target.sharedRoleId } : {}),
          }),
        );
        if (result.ok) postId = result.postId;
      } else if (target.kind === 'comment') {
        result = await reach(() => addCommentAction(target.postId, input));
      } else {
        result = await reach(() => editPostAction(target.postId, input));
      }
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (result.warnings.length > 0) {
        setWarnings(result.warnings);
        return;
      }
      setWarnings([]);
      if (target.kind !== 'edit') setText('');
      onDone?.(postId);
      router.refresh();
    });

  const label =
    target.kind === 'post'
      ? canBeEmpty
        ? 'Add a few words (optional)'
        : 'Write a post'
      : isComment
        ? 'Write a comment'
        : 'Change your post';
  const submit = target.kind === 'post' ? 'Post' : isComment ? 'Comment' : 'Save';

  return (
    <div
      className={styles.composer}
      data-testid={`composer-${target.kind}`}
      data-slim={(target.kind !== 'edit' && !canBeEmpty && text === '') || undefined}
    >
      {name ? <Avatar name={name} /> : null}
      <div className={styles.composerMain}>
        <TextAreaField
          name={`${target.kind}-text`}
          label={label}
          hideLabel={!canBeEmpty}
          placeholder={canBeEmpty ? 'Why it may suit someone here' : PLACEHOLDER[target.kind]}
          rows={1}
          maxLength={max}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            onText?.(event.target.value);
            setWarnings([]);
          }}
        />
        {warnings.length > 0 ? (
          <div className={styles.notice} role="alert" data-testid="sensitive-warning">
            <Icon name="info" size="sm" />
            <div>
              <span>
                This looks like it has {listOf(warnings)} in it. If it belongs to someone else, take
                it out. Nothing has been posted yet.
              </span>
              <div className={styles.row}>
                <Button size="sm" busy={pending} onClick={() => send(true)}>
                  Post anyway
                </Button>
                <Button size="sm" variant="quiet" onClick={() => setWarnings([])}>
                  Let me change it
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className={styles.composerFoot}>
            <PostingReminder />
            <div className={styles.row}>
              <Button
                variant="primary"
                size="sm"
                busy={pending}
                disabled={!canBeEmpty && !text.trim()}
                onClick={() => send(false)}
              >
                {submit}
              </Button>
              {onCancel ? (
                <Button size="sm" onClick={onCancel}>
                  Cancel
                </Button>
              ) : null}
            </div>
          </div>
        )}
        <p role="alert" className={styles.formError} hidden={!error}>
          {error}
        </p>
      </div>
    </div>
  );
}
