import { integer, pgTable, primaryKey, timestamp, varchar } from 'drizzle-orm/pg-core';

/** Drizzle definition for the guide's marks. The SQL in `drizzle/` is the source of truth. */
export const guideMarks = pgTable(
  'guide_marks',
  {
    userId: integer('user_id').notNull(),
    /** "tip:job-pitch", "path:hidden". See `types.ts`. */
    mark: varchar('mark', { length: 60 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.mark] })],
);
