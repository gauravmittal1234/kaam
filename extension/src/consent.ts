import { NOTICE_TEXT, NOTICE_VERSION, type ConsentRecord } from './contract';

export type CaptureMode = 'everyone' | 'mic_only';
export type EmployerPolicy = 'forbids' | 'no_known_rule' | 'not_checked';
export type MicPermission = 'granted' | 'prompt' | 'denied';

export interface GateInput {
  mode: CaptureMode;
  /** The "I have told the other participants" tick. */
  toldParticipants: boolean;
  /** The "I am wearing headphones" tick. It counts only for "my voice only". */
  wearsHeadphones: boolean;
  employerPolicy: EmployerPolicy;
  /** The "start anyway" tick shown only when the employer forbids notetakers. */
  employerOverride: boolean;
  micPermission: MicPermission;
}

export type GateReason =
  'tell_participants' | 'headphones_or_tell' | 'employer_override' | 'microphone';
export type GateResult = { allowed: true } | { allowed: false; reason: GateReason };

/** Decides whether Start may be pressed. The popup, the controller and the server all apply it. */
export function checkGate(input: GateInput): GateResult {
  if (input.mode === 'everyone' && !input.toldParticipants) {
    return { allowed: false, reason: 'tell_participants' };
  }
  // On loudspeakers the microphone hears the others as well, so this is no way around them.
  if (input.mode === 'mic_only' && !input.wearsHeadphones && !input.toldParticipants) {
    return { allowed: false, reason: 'headphones_or_tell' };
  }
  if (input.employerPolicy === 'forbids' && !input.employerOverride) {
    return { allowed: false, reason: 'employer_override' };
  }
  if (input.micPermission !== 'granted') return { allowed: false, reason: 'microphone' };
  return { allowed: true };
}

export async function noticeHash(text: string = NOTICE_TEXT): Promise<string> {
  return sha256Hex(new TextEncoder().encode(text));
}

export async function sha256Hex(data: BufferSource): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function buildConsentRecord(
  input: GateInput,
  extra: { noticeCopied: boolean; now: Date },
): Promise<ConsentRecord> {
  const gate = checkGate(input);
  if (!gate.allowed) throw new Error(`Consent gate is closed: ${gate.reason}`);
  return {
    noticeMode: input.mode === 'mic_only' ? 'mic_only' : 'told_participants',
    confirmedAt: extra.now.toISOString(),
    noticeVersion: NOTICE_VERSION,
    noticeTextSha256: await noticeHash(),
    noticeCopied: extra.noticeCopied,
    micOnlyBasis:
      input.mode === 'everyone'
        ? null
        : input.toldParticipants
          ? 'told_participants'
          : 'headphones',
  };
}
