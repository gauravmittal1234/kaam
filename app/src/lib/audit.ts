import { getDb, type DbOrTx } from '@/lib/db';
import { auditLogs } from '@/lib/db/schema';

export interface AuditEntry {
  /** Who acted. Omit when the system acted or the person is not known. */
  actorUserId?: number | null;
  /** Dotted verb, e.g. "session.created", "pitch.approved". */
  action: string;
  subjectType?: string;
  subjectId?: number;
  /** Small, non-sensitive context only. */
  detail?: Record<string, unknown>;
}

const FORBIDDEN_DETAIL_KEY =
  /secret|token|password|cookie|^(code|otp|body|text|html|content|transcript)$/i;

/** Refuse a detail that would keep a secret or somebody's words. */
export function assertPlainDetail(detail: Record<string, unknown>): void {
  const bad = Object.keys(detail).find((key) => FORBIDDEN_DETAIL_KEY.test(key));
  if (bad) throw new Error(`Audit detail must not carry "${bad}": no secrets or message content.`);
}

/** Append one row to the audit log. Pass `tx` to write inside a transaction. */
export async function recordAudit(entry: AuditEntry, tx: DbOrTx = getDb()): Promise<void> {
  const detail = entry.detail ?? {};
  assertPlainDetail(detail);
  await tx.insert(auditLogs).values({
    actorUserId: entry.actorUserId ?? null,
    action: entry.action,
    subjectType: entry.subjectType ?? null,
    subjectId: entry.subjectId ?? null,
    detail,
  });
}
