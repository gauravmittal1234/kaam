import type { CaptureMode, EmployerPolicy, GateReason, MicPermission } from './consent';
import { z } from 'zod';
import {
  PLATFORMS,
  type FinishReason,
  type Interview,
  type Platform,
  type Track,
} from './contract';
import type { NotetakerState } from './machine';
import type { EndReason, TrackSummary } from './recorder';
import type { UploaderStats } from './uploader';

/** Everything the service worker remembers about the current interview. Lives in session storage. */
export interface SessionState {
  phase: NotetakerState;
  sessionId: string | null;
  tabId: number | null;
  mode: CaptureMode | null;
  /** Company and role, shown in the popup. Never sent anywhere. */
  interviewLabel: string | null;
  startedAtMs: number | null;
  pausedAtMs: number | null;
  pausedTotalMs: number;
  pauseReason: 'user' | 'banner_lost' | null;
  endedAtMs: number | null;
  finishReason: FinishReason | null;
  /** How many chunks each track has recorded so far. */
  tracks: TrackSummary[];
  upload: UploaderStats;
  /** Set when the server said some audio never arrived. */
  incomplete: boolean;
  /** A plain-words problem to show in the popup. */
  problem: string | null;
}

export const EMPTY_UPLOAD: UploaderStats = { pending: 0, confirmed: 0, lost: [], blocked: null };

export const IDLE_SESSION: SessionState = {
  phase: 'idle',
  sessionId: null,
  tabId: null,
  mode: null,
  interviewLabel: null,
  startedAtMs: null,
  pausedAtMs: null,
  pausedTotalMs: 0,
  pauseReason: null,
  endedAtMs: null,
  finishReason: null,
  tracks: [],
  upload: EMPTY_UPLOAD,
  incomplete: false,
  problem: null,
};

export interface View {
  paired: boolean;
  accountLabel: string | null;
  origin: string;
  session: SessionState;
  /** Recordings the candidate deleted here that Rolish may still hold. */
  undeleted: number;
}

export type ControllerErrorCode =
  | 'not_allowed'
  | 'wrong_tab'
  | 'gate'
  | 'banner'
  | 'capture'
  | 'unauthorised'
  | 'pairing_code_invalid'
  | 'pairing_locked'
  | 'other_account'
  | 'limit'
  | 'employer_forbids'
  | 'consent_required'
  | 'network'
  | 'server';

export type Result =
  | { ok: true; view: View }
  | {
      ok: false;
      view: View;
      error: { code: ControllerErrorCode; message: string; reason?: GateReason };
    };

export interface StartInput {
  /** The tab in front of the candidate when they pressed Start. */
  tabId: number;
  mode: CaptureMode;
  toldParticipants: boolean;
  wearsHeadphones: boolean;
  employerOverride: boolean;
  noticeCopied: boolean;
  interviewId: string | null;
  interviewLabel: string | null;
  platform: Platform;
  micPermission: MicPermission;
}

export interface EmployerAnswer {
  policy: EmployerPolicy;
  companyName: string | null;
}

/** Popup to service worker. */
export type PopupMessage =
  | { type: 'popup/open'; tabId: number | null }
  | { type: 'popup/view' }
  | { type: 'popup/pair'; code: string }
  | { type: 'popup/disconnect' }
  | { type: 'popup/openConsent'; tabId: number }
  | { type: 'popup/cancelConsent' }
  | { type: 'popup/interviews' }
  | { type: 'popup/employerCheck'; interviewId: string }
  | { type: 'popup/start'; input: StartInput }
  | { type: 'popup/pause' }
  | { type: 'popup/resume' }
  | { type: 'popup/stop' }
  | { type: 'popup/abort' }
  | { type: 'popup/forgetDeletes' }
  | { type: 'popup/reset' };

export type InterviewsAnswer = { ok: true; interviews: Interview[] } | { ok: false };

/** Service worker to offscreen document. Every one carries `target: 'offscreen'`. */
export type OffscreenCommand =
  | {
      type: 'offscreen/start';
      sessionId: string;
      mode: CaptureMode;
      streamId: string | null;
      token: string;
      startedAtMs: number;
    }
  | { type: 'offscreen/pause' }
  | { type: 'offscreen/resume' }
  | { type: 'offscreen/stop' }
  | { type: 'offscreen/drain'; sessionId: string; token: string }
  | { type: 'offscreen/pending' }
  | { type: 'offscreen/abort' };

export type OffscreenReply =
  { ok: true; tracks?: TrackSummary[]; pending?: number } | { ok: false; error: string };

/** Offscreen document to service worker. */
export type OffscreenEvent =
  | { type: 'recorded'; track: Track; chunkCount: number }
  | { type: 'progress'; stats: UploaderStats }
  | { type: 'drained' }
  | { type: 'ended'; reason: EndReason };

export type BannerAction = 'pause' | 'resume' | 'stop';
/** Banner (on the call tab) to service worker. */
export interface BannerMessage {
  type: 'banner/action';
  action: BannerAction;
}
/** Service worker to banner. */
export type BannerCommand =
  { type: 'banner/state'; phase: 'recording' | 'paused' } | { type: 'banner/remove' };

/** Checked by the service worker before a start request is acted on. */
export const startInputSchema = z.object({
  tabId: z.number().int().nonnegative(),
  mode: z.enum(['everyone', 'mic_only']),
  toldParticipants: z.boolean(),
  wearsHeadphones: z.boolean(),
  employerOverride: z.boolean(),
  noticeCopied: z.boolean(),
  interviewId: z.string().min(1).max(64).nullable(),
  interviewLabel: z.string().max(260).nullable(),
  platform: z.enum(PLATFORMS),
  micPermission: z.enum(['granted', 'prompt', 'denied']),
});
