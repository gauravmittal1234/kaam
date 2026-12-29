import type { PostView } from './posts';

/** What a post is, from what is in it. Nobody has to label what they write. */
export type PostKind = 'job' | 'question' | 'words';

type Seen = Pick<PostView, 'body' | 'sharedRole' | 'isHidden'>;

export function kindOf(post: Seen): PostKind {
  if (post.isHidden) return 'words';
  if (post.sharedRole) return 'job';
  // A question mark in a link is not a question.
  return /\?(\s|$)/.test((post.body ?? '').replace(/https?:\/\/\S+/g, '')) ? 'question' : 'words';
}

/** Asked by somebody else, and nobody has said a word yet. */
export const isWaiting = (post: Seen & Pick<PostView, 'isYours' | 'commentCount'>): boolean =>
  kindOf(post) === 'question' && !post.isYours && post.commentCount === 0;
