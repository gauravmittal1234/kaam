import { Thread } from '@/modules/hiring/components';
import type { InvitationMessage } from '../invitations';
import styles from './people.module.css';

/** The note, the answer, and what both wrote after it. All typed by people: shown as text only. */
export function InvitationTalk({
  side,
  note,
  answer,
  messages,
  otherName,
}: {
  side: 'hiring' | 'candidate';
  note: { by: string; text: string; at: Date };
  answer: { text: string; at: Date } | null;
  messages: InvitationMessage[];
  /** The other side, where a message does not say who wrote it. */
  otherName: string;
}) {
  return (
    <div className={styles.talk}>
      <Thread
        mine={side}
        path=""
        hasOlder={false}
        isOlder={false}
        events={answer ? [{ id: 'answer', ...answer }] : []}
        messages={[
          // Before every message, whatever its number.
          {
            id: 0,
            side: 'hiring',
            senderName: note.by,
            body: note.text,
            sentAt: note.at,
            isUnread: false,
          },
          ...messages.map((message) => ({
            id: message.id,
            side: message.side,
            senderName: message.authorName ?? otherName,
            body: message.body,
            sentAt: message.at,
            isUnread: message.isUnread,
          })),
        ]}
      />
    </div>
  );
}
