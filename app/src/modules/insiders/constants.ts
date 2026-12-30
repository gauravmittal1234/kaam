import type { PaymentsMode } from '@/lib/payments-mode';

/** Words, prices and limits for insider sessions. Safe to import from client components. */

/** The insider's part of the price. Payment fees and tax come out of the other part. */
export const INSIDER_SHARE_PERCENT = 70;
export const payoutFor = (pricePaise: number): number =>
  Math.floor((pricePaise * INSIDER_SHARE_PERCENT) / 100);

/**
 * What Rolish sells. An insider picks one of `prices` for each length; `pricePaise` is the usual
 * one, which they start with. The founder has to confirm all of them (decisions 200 and 876).
 */
export const SESSION_KINDS = [
  {
    minutes: 20,
    pricePaise: 60_000,
    payoutPaise: 42_000,
    prices: [40_000, 60_000, 80_000, 100_000],
  },
  {
    minutes: 45,
    pricePaise: 150_000,
    payoutPaise: 105_000,
    prices: [100_000, 150_000, 200_000, 250_000],
  },
] as const;
export type SessionMinutes = (typeof SESSION_KINDS)[number]['minutes'];
export const SESSION_MINUTES: readonly number[] = SESSION_KINDS.map((kind) => kind.minutes);
export const kindFor = (minutes: number) => SESSION_KINDS.find((kind) => kind.minutes === minutes);

/** What one insider charges, by length. */
export type Prices = Partial<Record<number, number>>;

/** "₹600", or "₹600.50" when there are paise. */
export function formatPaise(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const whole = Math.floor(Math.abs(paise) / 100);
  const rest = Math.abs(paise) % 100;
  const digits = String(whole).replace(/(\d)(?=(\d\d)+\d$)/g, '$1,');
  return `${sign}₹${digits}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

export const TOPICS = [
  'team',
  'role',
  'interview_process',
  'career',
  'profile_review',
  'practice',
] as const;
export type Topic = (typeof TOPICS)[number];
export const TOPIC_LABEL: Record<Topic, string> = {
  team: 'The team and how it works',
  role: 'What the role is like',
  interview_process: 'How the interview process runs',
  career: 'Growing a career there',
  profile_review: 'A look at your profile',
  practice: 'Interview practice',
};
/** The same, in the fewest words: on something to press, or in a sentence. */
export const TOPIC_SHORT: Record<Topic, string> = {
  team: 'The team',
  role: 'The role',
  interview_process: 'How interviews run',
  career: 'Growing there',
  profile_review: 'Your profile',
  practice: 'Interview practice',
};

export const LANGUAGES = [
  'en',
  'hi',
  'bn',
  'te',
  'mr',
  'ta',
  'gu',
  'kn',
  'ml',
  'or',
  'pa',
  'ur',
] as const;
export type Language = (typeof LANGUAGES)[number];
export const LANGUAGE_LABEL: Record<Language, string> = {
  en: 'English',
  hi: 'Hindi',
  bn: 'Bengali',
  te: 'Telugu',
  mr: 'Marathi',
  ta: 'Tamil',
  gu: 'Gujarati',
  kn: 'Kannada',
  ml: 'Malayalam',
  or: 'Odia',
  pa: 'Punjabi',
  ur: 'Urdu',
};

/** What an insider agrees to, one tick each. Change the version when the words change. */
export const INSIDER_TERMS_VERSION = '2026-12-27';
export const INSIDER_TERMS = {
  outsideWorkAllowed:
    'My employer’s rules allow this kind of paid work outside my job, or I have its permission. I have checked.',
  employerNotExcluded:
    'I do not work for a government body, a public sector company or bank, or a regulator, and no rule of my profession forbids this.',
  noConfidential:
    'I will not share confidential information, interview questions or case material, and I will not record the conversation.',
  noReferralSale:
    'I will not sell, promise or hint at a referral, an interview or a job. If I choose to refer someone, it is free and my own decision.',
} as const;
export type InsiderTerm = keyof typeof INSIDER_TERMS;

/** What a candidate reads and agrees to before paying. */
export const CANDIDATE_TERMS =
  'I am buying a conversation. It is not a referral, an interview or a job, and nobody has promised me one. I will not ask for confidential information or interview questions, and I will not record.';

export type { PaymentsMode };

/** Said wherever a price or a payout is shown. Null once money is real. */
export const PAYMENTS_NOTE: Record<PaymentsMode, string | null> = {
  off: 'Rolish cannot take payments, so nobody can book a session, pay for one or be paid for now.',
  stand_in:
    'This is a test. Payments are not live. No card, UPI or bank is involved: amounts here are test entries and nobody is charged or paid.',
  test: 'This is a test. Payments are not live. Razorpay’s payment page opens in its test mode: use its test card or test UPI, never your own. Nobody is charged or paid.',
  live: null,
};

/** After an amount or a payment button, until money is real. */
export const testMark = (mode: PaymentsMode): string => (mode === 'live' ? '' : ' (test)');

export const BOOKING_OFF =
  'Booking is not open yet. Rolish cannot take payments, so no session can be booked for now.';

export const SESSION_STATUSES = [
  'held',
  'expired',
  'confirmed',
  'completed',
  'cancelled',
  'candidate_no_show',
  'insider_no_show',
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];
export type SessionSide = 'candidate' | 'insider';
/**
 * Why a session that is over does not settle by itself: the two disagree, the insider asked
 * to move it and no new time was picked, or nobody could join. A person decides, unless the
 * candidate says what happened first.
 */
export type WaitReason = 'disputed' | 'move_unanswered' | 'no_link';

export const REPORT_CATEGORIES = [
  'paid_referral',
  'confidential',
  'absence',
  'conduct',
  'impersonation',
  'payment',
  'other',
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];
export const REPORT_CATEGORY_LABEL: Record<ReportCategory, string> = {
  paid_referral: 'A referral, interview or job was offered or asked for in return for money',
  confidential: 'Confidential information or interview questions were shared or asked for',
  absence: 'We disagree about who came',
  conduct: 'Rude, harassing or unsafe behaviour',
  impersonation: 'This person is not who they say they are',
  payment: 'A problem with the money',
  other: 'Something else',
};

export const REFERRAL_ANSWERS = ['not_mentioned', 'discussed_free', 'asked_for_money'] as const;
export type ReferralAnswer = (typeof REFERRAL_ANSWERS)[number];
export const REFERRAL_ANSWER_LABEL: Record<ReferralAnswer, string> = {
  not_mentioned: 'No, it did not come up in return for money',
  discussed_free: 'We talked about a referral, with no money or favour asked for it',
  asked_for_money: 'Yes, money or a favour was asked for or offered for it',
};

/** New payout details wait this long before money goes there, so that a stranger's are noticed. */
export const DETAILS_WAIT_HOURS = 24;
export const PAYOUT_DAY = 'Monday';
export const SESSION_NOTE_MAX = 4000;

export const ABOUT_MAX = 600;
export const NOTE_MAX = 1000;
export const COMMENT_MAX = 1000;
export const LINK_MAX = 500;

/** A slot is kept this long while the candidate pays. */
export const HOLD_MINUTES = 10;
/** Holds one candidate may start in 24 hours. */
export const HOLDS_PER_DAY = 20;
export const REPORTS_PER_DAY = 10;
/** How far ahead a session must be booked, and how far it may be. */
export const MIN_NOTICE_HOURS = 24;
export const BOOKING_DAYS = 28;
export const SLOT_STEP_MINUTES = 30;
/** Times a candidate may move one session. A move the insider asked for does not count. */
export const MAX_MOVES = 2;
/** The candidate sees the meeting link from this long before the start until this long after the end. */
export const LINK_OPENS_MINUTES = 60;
export const LINK_CLOSES_MINUTES = 30;
/** From this long after the start, either side may say the other did not come. */
export const ABSENCE_AFTER_MINUTES = 10;
/** A session settles by itself this long after it ended, or after someone said the other was absent. */
export const SETTLE_AFTER_HOURS = 24;
/** Feedback can be given for this long after the end. */
export const FEEDBACK_DAYS = 14;
/** An insider hears this long before their work-email check ends. */
export const CHECK_NOTICE_DAYS = 14;
export const MAX_WEEKLY_WINDOWS = 21;
export const MAX_CHANGES = 60;
