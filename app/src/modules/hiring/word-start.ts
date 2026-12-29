import { sql, type AnyColumn, type SQL } from 'drizzle-orm';

/** A word of this text starts with what was typed, whatever its case. Wildcards are plain text. */
export function hasWordStarting(column: AnyColumn, typed: string): SQL {
  const literal = typed.replace(/[\\%_]/g, (char) => `\\${char}`);
  return sql`(' ' || ${column}) ILIKE ${`% ${literal}%`} ESCAPE '\\'`;
}
