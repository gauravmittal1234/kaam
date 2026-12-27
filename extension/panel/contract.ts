/**
 * The contract between the LinkedIn side panel and the Rolish server. The app and the
 * extension each hold this file, byte for byte (`contract-copy.test.ts`).
 *
 * The panel knows one thing about a LinkedIn page: its address, taken when the person clicks
 * the toolbar button. Everything else in a request was typed by them. Addresses travel in
 * the body of a POST, never in a URL, because URLs end up in logs.
 */
import { z } from 'zod';

export const PATHS = {
  pair: '/api/panel/v1/pair',
  revoke: '/api/panel/v1/revoke',
  person: '/api/panel/v1/person',
  save: '/api/panel/v1/save',
  message: '/api/panel/v1/message',
} as const;

/** The Rolish page that shows the pairing code. */
export const CONNECT_PAGE = '/network/side-panel';

export const LIMITS = {
  pairingCodeLength: 8,
  pairingCodeTtlSeconds: 600,
  /** Wrong codes allowed per network address in ten minutes. */
  pairingAttempts: 5,
  tokenTtlDays: 90,
  jobs: 5,
  companies: 200,
} as const;

export const ERROR_CODES = [
  'invalid_request', // 400, with a message that says what to correct
  'pairing_code_invalid', // 400
  'unauthorised', // 401
  'not_found', // 404
  'pairing_locked', // 429
  'server_error', // 500
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
export const errorResponseSchema = z.object({
  error: z.object({ code: z.enum(ERROR_CODES), message: z.string().max(300) }),
});

const id = z.number().int().positive().max(2_147_483_647);

/** Upper-case letters and digits without 0, O, 1, I. */
export const PAIRING_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;
export const pairRequestSchema = z.object({
  code: z.string().regex(PAIRING_CODE_PATTERN),
  deviceLabel: z.string().min(1).max(60),
});
export type PairRequest = z.infer<typeof pairRequestSchema>;
export const pairResponseSchema = z.object({
  token: z.string().min(43).max(200),
  /** First name only. */
  accountLabel: z.string().min(1).max(80),
});
export type PairResponse = z.infer<typeof pairResponseSchema>;
export const revokeResponseSchema = z.object({ revoked: z.literal(true) });

const profileUrl = z.string().min(1).max(400);
export const personRequestSchema = z.object({ profileUrl });
export const saveRequestSchema = z.object({
  profileUrl,
  /** Needed for somebody who is not in the network yet. */
  name: z.string().max(200).optional(),
  company: z.string().max(200),
  position: z.string().max(400).optional(),
});
export type SaveRequest = z.infer<typeof saveRequestSchema>;

export const personResponseSchema = z.object({
  /** Null for somebody who is not in the candidate's network yet. */
  person: z
    .object({
      id,
      name: z.string(),
      firstName: z.string(),
      companyName: z.string().nullable(),
      position: z.string().nullable(),
    })
    .nullable(),
  /** The candidate's matches at this person's company, best first. */
  jobs: z
    .array(
      z.object({
        roleId: id,
        title: z.string(),
        companyName: z.string(),
        pitchId: id.nullable(),
      }),
    )
    .max(LIMITS.jobs),
  /** Companies the candidate has matches at, offered while typing. */
  companies: z.array(z.string()).max(LIMITS.companies),
});
export type PersonResponse = z.infer<typeof personResponseSchema>;

export const messageRequestSchema = z.object({
  personId: id,
  kind: z.enum(['advice', 'referral']),
  roleId: id.nullable(),
});
export type MessageRequest = z.infer<typeof messageRequestSchema>;
export const messageResponseSchema = z.object({ text: z.string() });
