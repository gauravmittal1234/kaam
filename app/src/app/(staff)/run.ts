import { revalidatePath } from 'next/cache';
import type { z } from 'zod';
import { requireStaff } from '@/lib/auth/staff-request';
import { errors, isAppError, toPublicError } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { runStaffAction, type StaffActionEntry } from '@/modules/staff';

/** What a staff form shows after it was sent. */
export interface StaffFormState {
  ok?: string;
  error?: string;
}

interface Decision<T> {
  /** What goes on the record. Choices and amounts only. */
  entry: (input: T) => StaffActionEntry;
  /** Set when it cannot be undone: the form must then carry the confirmation. */
  needsConfirmation?: boolean;
  /** `by` is the label the modules store: "staff:<id>". Answers with the line to show. */
  work: (input: T, by: string) => Promise<string>;
}

/**
 * The one way a staff action runs: check for staff in the database (anyone else gets "page
 * not found"), check what the browser sent, write the record, do it, close the record.
 */
export async function runDecision<T>(
  schema: z.ZodType<T>,
  formData: FormData,
  decision: Decision<T>,
): Promise<StaffFormState> {
  const staff = await requireStaff();
  try {
    const fields = Object.fromEntries(
      [...formData].filter(([name, value]) => typeof value === 'string' && !name.startsWith('$')),
    );
    const parsed = schema.safeParse(fields);
    if (!parsed.success) {
      throw errors.validation(parsed.error.issues[0]?.message ?? 'Check the form and try again.');
    }
    if (decision.needsConfirmation && fields.confirmed !== 'yes') {
      throw errors.validation('This cannot be undone. Open the form again and confirm it.');
    }
    const ok = await runStaffAction(staff, decision.entry(parsed.data), () =>
      decision.work(parsed.data, `staff:${staff.id}`),
    );
    revalidatePath('/staff', 'layout');
    return { ok };
  } catch (error) {
    if (!isAppError(error) || error.code === 'internal') {
      getLogger().error('staff.action_failed', { err: error });
    }
    return { error: toPublicError(error).message };
  }
}
