import { integer, pgTable, timestamp } from 'drizzle-orm/pg-core';

export const jobReadUsage = pgTable('job_read_usage', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 }),
  userId: integer('user_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
