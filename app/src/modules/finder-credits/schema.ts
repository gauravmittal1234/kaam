import { date, integer, numeric, pgTable, timestamp, unique } from 'drizzle-orm/pg-core';

/** Credits of the email finder used in each month. The SQL in `drizzle/` is the source of truth. */
export const finderCredits = pgTable(
  'finder_credits',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 }),
    /** The first day of the month in India. */
    month: date('month', { mode: 'string' }).notNull(),
    creditsUsed: numeric('credits_used', { precision: 10, scale: 2, mode: 'number' })
      .notNull()
      .default(0),
    requests: integer('requests').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [unique('finder_credits_month_key').on(table.month)],
);
