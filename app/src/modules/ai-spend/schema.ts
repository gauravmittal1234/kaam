import { bigint, date, integer, pgTable, timestamp, unique, varchar } from 'drizzle-orm/pg-core';

/** What the paid AI has cost. The SQL in `drizzle/` is the source of truth. */

const count = (name: string) => bigint(name, { mode: 'number' }).notNull().default(0);

export const aiSpend = pgTable(
  'ai_spend',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 }),
    day: date('day', { mode: 'string' }).notNull(),
    task: varchar('task', { length: 60 }).notNull(),
    model: varchar('model', { length: 100 }).notNull(),
    calls: integer('calls').notNull().default(0),
    inputUnits: count('input_units'),
    outputUnits: count('output_units'),
    searches: integer('searches').notNull().default(0),
    costMicros: count('cost_micros'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [unique('ai_spend_day_task_model_key').on(table.day, table.task, table.model)],
);
