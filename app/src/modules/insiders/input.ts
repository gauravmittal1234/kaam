import type { z } from 'zod';
import { errors } from '@/lib/errors';

/** Check what someone sent. The first problem is said in words they can act on. */
export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check the form.');
  }
  return parsed.data;
}
