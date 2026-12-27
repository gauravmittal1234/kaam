import { integer, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core';
import type { AccountKind } from '@/lib/db/schema';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

/** Mirrors drizzle/20261227_1300. Only this module reads or writes it. */
export const closedAccounts = pgTable('closed_accounts', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 }),
  userId: integer('user_id').notNull(),
  kind: varchar('kind', { length: 20 }).$type<AccountKind>().notNull(),
  email: varchar('email', { length: 320 }),
  displayName: varchar('display_name', { length: 120 }),
  closedAt: ts('closed_at').notNull(),
  keepUntil: ts('keep_until').notNull(),
  erasedAt: ts('erased_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});
