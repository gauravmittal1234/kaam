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

export const TOUR_STATUSES = ['running', 'finished', 'closed'] as const;

/** How far a person is in the guided tour. No row: they have not answered the welcome card. */
export const guideTours = pgTable('guide_tours', {
  userId: integer('user_id').primaryKey(),
  status: varchar('status', { length: 20 }).$type<(typeof TOUR_STATUSES)[number]>().notNull(),
  /** Where they are, or where they closed it. The names are in `tour/stops.ts`. */
  stop: varchar('stop', { length: 40 }).notNull(),
  startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' }),
  finishedAt: timestamp('finished_at', { withTimezone: true, mode: 'date' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});
