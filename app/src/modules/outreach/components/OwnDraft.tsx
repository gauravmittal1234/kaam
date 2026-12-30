'use client';

import { useState } from 'react';
import {
  followUpBriefAction,
  replyBriefAction,
  saveOwnFollowUpAction,
  saveOwnReplyAction,
} from '@/app/actions/outreach';
import { Problem, useRun } from '@/components/forms';
import { CopyBrief } from '@/components/forms/CopyBrief';
import { Button, TextAreaField } from '@/components/ui';
import styles from './outreach.module.css';

/** A follow-up or a reply by the person's own AI: copy the brief, and paste what it wrote. */
export function OwnDraft({
  of,
  id,
  isOpen = false,
}: {
  of: 'follow_up' | 'reply';
  /** The follow-up; for a reply, the pitch it is about. */
  id: number;
  isOpen?: boolean;
}) {
  const { pending, error, run } = useRun();
  const [text, setText] = useState('');
  const isReply = of === 'reply';
  return (
    <details className={styles.editor} open={isOpen} data-testid="own-draft">
      <summary>Use my own AI</summary>
      <form
        className={styles.editorBody}
        onSubmit={(event) => {
          event.preventDefault();
          run(
            () => (isReply ? saveOwnReplyAction(id, text) : saveOwnFollowUpAction(id, text)),
            () => setText(''),
          );
        }}
      >
        <CopyBrief
          variant="outline"
          testId="copy-message-brief"
          load={() => (isReply ? replyBriefAction(id) : followUpBriefAction(id))}
          next={
            isReply
              ? 'Copied. Paste it into Claude, ChatGPT, Gemini or another chat. We left their message out: paste it where the brief says so, if you want your AI to see it.'
              : 'Copied. Paste it into Claude, ChatGPT, Gemini or another chat. It holds your profile without your name, the job and your first email.'
          }
        />
        <TextAreaField
          name="own"
          label="Paste what it wrote"
          rows={5}
          value={text}
          maxLength={20_000}
          hint={
            isReply
              ? 'We add the greeting and your name. It is not checked against your profile, so read it closely.'
              : 'We add the greeting, the link to your page and your name. It is not checked against your profile, so read it closely.'
          }
          onChange={(event) => setText(event.target.value)}
        />
        <Problem error={error} />
        <div>
          <Button type="submit" size="sm" busy={pending} disabled={text.trim() === ''}>
            Make it my draft
          </Button>
        </div>
      </form>
    </details>
  );
}
