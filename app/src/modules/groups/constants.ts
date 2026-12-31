/** Limits and fixed lists for candidate groups. */

/** The most members one group can have. */
export const GROUP_MAX_MEMBERS = 500;
/** A search party is a few friends: this many at most, and one invitation link for a week. */
export const PARTY_MAX_MEMBERS = 5;
export const PARTY_INVITE_DAYS = 7;
/** Pages one member can ask a party to read at a time. */
export const PARTY_PAGES_EACH = 5;
/** The most groups one candidate can be in at once. */
export const GROUPS_PER_CANDIDATE = 20;
/** Groups one candidate can create in 24 hours. */
export const GROUPS_CREATED_PER_DAY = 3;
/** Posts, comments and reports one candidate can make in 24 hours, across all groups. */
export const POSTS_PER_DAY = 30;
export const COMMENTS_PER_DAY = 100;
export const REPORTS_PER_DAY = 20;

export const GROUP_NAME_MIN = 3;
export const GROUP_NAME_MAX = 80;
export const GROUP_DESCRIPTION_MAX = 500;
export const GROUP_TOPICS_MAX = 5;
export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 40;
export const POST_MAX_CHARS = 4000;
export const COMMENT_MAX_CHARS = 2000;
export const REPORT_DETAILS_MAX = 1000;

/** Invite links that can be live for one group at a time, and the expiry choices in days. */
export const INVITES_LIVE_PER_GROUP = 5;
export const INVITE_EXPIRY_DAYS = [1, 7, 30] as const;
/** Random bytes in an invite token: 256 bits. */
export const INVITE_TOKEN_BYTES = 32;

export const FEED_PAGE_SIZE = 20;
/** Comments shown at once under a post: the newest, with a link to the ones before. */
export const COMMENTS_SHOWN_MAX = 200;
export const OPEN_GROUPS_PAGE_SIZE = 20;

/** Removed content and its report trail are kept, out of view, this long; then blanked. */
export const REMOVED_CONTENT_KEPT_DAYS = 180;
/** A complaint must be acknowledged within this many hours. */
export const REPORT_ACK_HOURS = 24;
/** "New activity in your groups" is sent to one person at most this often. */
export const DIGEST_GAP_HOURS = 24;

export const JOIN_MODES = ['open', 'invite'] as const;
export type JoinMode = (typeof JOIN_MODES)[number];
export const MEMBER_ROLES = ['owner', 'moderator', 'member'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const GROUP_TOPICS = [
  'product',
  'engineering',
  'design',
  'data',
  'sales_marketing',
  'operations',
  'finance',
  'people_hr',
  'legal',
  'support',
  'freshers',
  'career_switch',
  'interview_prep',
  'remote_work',
] as const;
export type GroupTopic = (typeof GROUP_TOPICS)[number];
export const TOPIC_LABEL: Record<GroupTopic, string> = {
  product: 'Product',
  engineering: 'Engineering',
  design: 'Design',
  data: 'Data',
  sales_marketing: 'Sales and marketing',
  operations: 'Operations',
  finance: 'Finance',
  people_hr: 'People and HR',
  legal: 'Legal',
  support: 'Customer support',
  freshers: 'Freshers',
  career_switch: 'Changing careers',
  interview_prep: 'Interview prep',
  remote_work: 'Remote work',
};

/**
 * Why a member reports something, and how many hours the platform has to act on it.
 * The 2-hour kinds are the ones the IT Rules give two hours for; they are the top of
 * the queue and a group's moderators cannot dismiss them.
 */
export const REPORT_CATEGORIES = [
  'child_safety',
  'sexual_content',
  'impersonation',
  'personal_data',
  'harassment',
  'false_claims',
  'illegal',
  'spam',
  'other',
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];
export const REPORT_CATEGORY: Record<ReportCategory, { label: string; hours: number }> = {
  child_safety: { label: 'Child sexual abuse material', hours: 2 },
  sexual_content: { label: 'Nudity or sexual content', hours: 2 },
  impersonation: { label: 'Pretending to be someone else', hours: 2 },
  personal_data: {
    label: 'Someone’s personal details or a confidential document (offer letter, salary slip)',
    hours: 36,
  },
  harassment: { label: 'Harassment or threats', hours: 36 },
  false_claims: { label: 'False statements about a person or company', hours: 36 },
  illegal: { label: 'Something else that is against the law', hours: 36 },
  spam: { label: 'Spam or selling', hours: 168 },
  other: { label: 'Something else', hours: 168 },
};

/** Why the platform took something down, and the hours the rule allows. */
export const TAKEDOWN_REASONS = [
  'court_order',
  'government_order',
  'child_safety',
  'sexual_content',
  'impersonation',
  'unlawful_content',
  'personal_data',
  'terms',
] as const;
export type TakedownReason = (typeof TAKEDOWN_REASONS)[number];
export const TAKEDOWN_HOURS: Record<TakedownReason, number> = {
  court_order: 3,
  government_order: 3,
  child_safety: 2,
  sexual_content: 2,
  impersonation: 2,
  unlawful_content: 36,
  personal_data: 36,
  terms: 168,
};

/** 1: act within 2 or 3 hours (top of the queue). 2: within 36 hours. 3: within 7 days. */
export function priorityForHours(hours: number): 1 | 2 | 3 {
  return hours <= 3 ? 1 : hours <= 36 ? 2 : 3;
}

export type SensitiveKind = 'phone' | 'email' | 'aadhaar' | 'pan';
