import { z } from 'zod';
import { errors } from './errors';

/** Text a person typed: control characters out, trimmed, and no longer than `limit`. */
export const typedText = (limit: number, what: string) =>
  z
    .string({ message: `Check ${what}.` })
    .transform((value) =>
      value
        .replace(/\r\n?/g, '\n')
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
        .trim(),
    )
    .pipe(z.string().max(limit, `Keep ${what} under ${limit} characters.`));

/** Input checked against a schema. The first problem, in words, becomes the error. */
export function readInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check what you typed.');
  }
  return parsed.data;
}
