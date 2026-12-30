import {
  boolean,
  char,
  date,
  integer,
  jsonb,
  pgTable,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';
import type { BlockReason } from './types';

/** Drizzle definitions for the resume section. The SQL in `drizzle/` is the source of truth. */

const id = () => integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => ts('created_at').notNull().defaultNow();
const updatedAt = () => ts('updated_at').notNull().defaultNow();

export const resumeSettings = pgTable('resume_settings', {
  id: id(),
  userId: integer('user_id').notNull(),
  /** Always read through `resumeSettingsSchema`. */
  settings: jsonb('settings').$type<unknown>().notNull(),
  /** The photo for the types that carry one. */
  photoKey: varchar('photo_key', { length: 200 }),
  /** The square one for the page on the web. */
  webPhotoKey: varchar('web_photo_key', { length: 200 }),
  /** The pictures in their work stories. Which one stands where is in the settings. */
  pictureKeys: varchar('picture_keys', { length: 200 }).array().notNull().default([]),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const resumePages = pgTable('resume_pages', {
  id: id(),
  userId: integer('user_id').notNull(),
  publishedAt: ts('published_at'),
  /** The public copy. Always read through `resumeDocumentSchema`. */
  content: jsonb('content').$type<unknown>(),
  contentHash: char('content_hash', { length: 64 }),
  fileKey: varchar('file_key', { length: 200 }),
  /** The page's own copy of the photo. */
  photoKey: varchar('photo_key', { length: 200 }),
  /** The page's own copies of the pictures in the stories. */
  pictureKeys: varchar('picture_keys', { length: 200 }).array().notNull().default([]),
  showsEmail: boolean('shows_email').notNull().default(false),
  showsPhone: boolean('shows_phone').notNull().default(false),
  showsCity: boolean('shows_city').notNull().default(false),
  showsLinks: boolean('shows_links').notNull().default(false),
  isListed: boolean('is_listed').notNull().default(false),
  blockedAt: ts('blocked_at'),
  blockedReason: varchar('blocked_reason', { length: 20 }).$type<BlockReason>(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const resumePageAddresses = pgTable('resume_page_addresses', {
  id: id(),
  pageId: integer('page_id').notNull(),
  address: varchar('address', { length: 40 }).notNull(),
  retiredAt: ts('retired_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** What a person prepares for their LinkedIn profile. */
export const linkedinMakeovers = pgTable('linkedin_makeovers', {
  id: id(),
  userId: integer('user_id').notNull(),
  /** Always read through `choicesSchema`. */
  choices: jsonb('choices').$type<unknown>().notNull().default({}),
  /** The AI's last answer, checked. Always read through `writtenSchema`. */
  written: jsonb('written').$type<unknown>(),
  askedOn: date('asked_on', { mode: 'string' }),
  askedCount: integer('asked_count').notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
