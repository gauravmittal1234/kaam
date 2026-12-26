import { linkify } from '../text';
import styles from './groups.module.css';

/**
 * Words typed by a member. React escapes every piece; nothing is ever set as HTML. Only
 * an address that starts with https:// becomes a link, opened in a new tab with
 * rel="noopener noreferrer nofollow ugc". The page never fetches it: no preview, no image.
 */
export function PostText({ text }: { text: string }) {
  return (
    <p className={styles.text}>
      {linkify(text).map((part, index) =>
        part.kind === 'link' ? (
          <a
            key={index}
            href={part.value}
            target="_blank"
            rel="noopener noreferrer nofollow ugc"
            referrerPolicy="no-referrer"
          >
            {part.value}
          </a>
        ) : (
          <span key={index}>{part.value}</span>
        ),
      )}
    </p>
  );
}
