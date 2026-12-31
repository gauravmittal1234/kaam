import { sql, type AnyColumn, type SQL } from 'drizzle-orm';

/** The same in a text of many lines, where a word can follow a bracket or a new line. */
export function hasWordStartingInText(column: AnyColumn, typed: string): SQL {
  const literal = typed.replace(/[^\p{L}\p{N}\s]/gu, (char) => `\\${char}`);
  return sql`${column} ~* ${/^[\p{L}\p{N}]/u.test(typed) ? `\\m${literal}` : literal}`;
}

/** A word of this text starts with what was typed, whatever its case. Wildcards are plain text. */
export function hasWordStarting(column: AnyColumn | SQL, typed: string): SQL {
  const literal = typed.replace(/[\\%_]/g, (char) => `\\${char}`);
  return sql`(' ' || ${column}) ILIKE ${`% ${literal}%`} ESCAPE '\\'`;
}
