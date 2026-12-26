-- Migration: 20261226_1401_create_outreach
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Sending approved pitches, follow-ups, replies, the tracker timeline and the hosted pitch page
-- Rollback: DROP TABLE outreach_events; ALTER TABLE outreach_messages DROP CONSTRAINT outreach_messages_reply_fk; DROP TABLE outreach_replies; DROP TABLE outreach_messages; DROP TABLE pitch_outreach;

-- One row per pitch the candidate has pressed Send on: where it stands, and its public page.
-- Belongs to the candidate: no hiring-side query reads it.
CREATE TABLE pitch_outreach (
  id                    integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  pitch_id              integer NOT NULL REFERENCES pitches (id),
  user_id               integer NOT NULL REFERENCES users (id),
  -- sent and replied are set by the system; the rest by the candidate.
  stage                 varchar(10) NOT NULL DEFAULT 'sent',
  stage_changed_at      timestamptz NOT NULL DEFAULT now(),
  -- 32 random bytes, base64url. The only thing in the page's address.
  page_token            varchar(64) NOT NULL,
  is_page_enabled       boolean NOT NULL DEFAULT true,
  -- Set when the first email has gone. Until then the page answers "not found".
  page_published_at     timestamptz,
  -- What the page shows, copied at send time from what was approved. Never pay, a phone
  -- number or a recipient.
  page_candidate_name   varchar(120) NOT NULL,
  page_role_title       varchar(300) NOT NULL,
  page_company_name     varchar(200) NOT NULL,
  page_case_study_title varchar(200),
  -- Unbounded by nature: the approved case study text. Shown escaped.
  page_case_study_body  text NOT NULL,
  -- The approved voice intro, if one was included.
  voice_intro_id        integer REFERENCES voice_intros (id),
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pitch_outreach_pitch_unique UNIQUE (pitch_id),
  CONSTRAINT pitch_outreach_token_unique UNIQUE (page_token),
  CONSTRAINT pitch_outreach_token_long CHECK (char_length(page_token) >= 43),
  CONSTRAINT pitch_outreach_stage_valid CHECK (
    stage IN ('sent', 'replied', 'interview', 'offer', 'closed', 'not_a_fit', 'withdrawn')
  )
);

-- Every email that goes out for a pitch, or is planned to: the first email, each follow-up,
-- each reply the candidate writes. A row's text is exactly what was or will be sent.
CREATE TABLE outreach_messages (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  pitch_id            integer NOT NULL REFERENCES pitches (id),
  user_id             integer NOT NULL REFERENCES users (id),
  kind                varchar(10) NOT NULL,
  -- 0 for the first email, 1.. for follow-ups in order. NULL for replies.
  step                smallint,
  status              varchar(14) NOT NULL,
  -- Follow-ups only: when it should be drafted.
  due_at              timestamptz,
  recipient_type      varchar(16),
  to_name             varchar(120),
  to_email            varchar(255) NOT NULL,
  cc_email            varchar(255),
  subject             varchar(300),
  -- Untrusted text (AI output or the candidate's own). Shown escaped.
  body                text,
  -- For an AI draft: the claims found and the quote behind each. A list written and read
  -- whole through one Zod schema (modules/outreach/types.ts) and never queried into.
  evidence            jsonb NOT NULL DEFAULT '[]',
  is_edited           boolean NOT NULL DEFAULT false,
  -- A sentence of ours when drafting failed. Never text from outside.
  draft_failure       varchar(300),
  approved_at         timestamptz,
  -- SHA-256 over exactly what was approved: subject, text, recipients, attachments.
  approved_hash       char(64),
  -- Replies only: the incoming message this answers.
  reply_to_reply_id   integer,
  sent_at             timestamptz,
  provider_message_id varchar(255),
  provider_thread_id  varchar(255),
  rfc_message_id      varchar(300),
  -- Set when the mail system reported that this message's address does not work.
  bounced_at          timestamptz,
  -- A sentence of ours when sending was refused or did not work.
  failure             varchar(300),
  cancel_reason       varchar(10),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT outreach_messages_kind_valid CHECK (kind IN ('first', 'follow_up', 'reply')),
  CONSTRAINT outreach_messages_status_valid CHECK (
    status IN ('planned', 'drafting', 'needs_approval', 'approved', 'queued', 'sent',
               'failed', 'skipped', 'cancelled')
  ),
  CONSTRAINT outreach_messages_step_fits_kind CHECK (
    (kind = 'first' AND step = 0) OR (kind = 'follow_up' AND step >= 1) OR
    (kind = 'reply' AND step IS NULL)
  ),
  CONSTRAINT outreach_messages_recipient_type_valid
    CHECK (recipient_type IN ('hiring_manager', 'recruiter', 'founder', 'careers_inbox')),
  CONSTRAINT outreach_messages_cancel_reason_valid
    CHECK (cancel_reason IN ('reply', 'candidate', 'stage')),
  CONSTRAINT outreach_messages_emails_lower
    CHECK (to_email = lower(to_email) AND cc_email = lower(cc_email)),
  -- Approved means a time and a fingerprint, together.
  CONSTRAINT outreach_messages_approval_complete
    CHECK ((approved_at IS NULL) = (approved_hash IS NULL)),
  -- Nothing is queued or sent without an approval of its exact content.
  CONSTRAINT outreach_messages_sendable_is_approved CHECK (
    status NOT IN ('approved', 'queued', 'sent') OR
    (approved_hash IS NOT NULL AND subject IS NOT NULL AND body IS NOT NULL)
  ),
  -- Sent means: a time and the mailbox's own ids for it.
  CONSTRAINT outreach_messages_sent_complete CHECK (
    (status = 'sent') = (sent_at IS NOT NULL) AND
    (sent_at IS NULL OR (provider_message_id IS NOT NULL AND provider_thread_id IS NOT NULL))
  )
);

-- One message per pitch and step: this is what makes a retried send harmless.
CREATE UNIQUE INDEX outreach_messages_pitch_step_unique
  ON outreach_messages (pitch_id, step)
  WHERE step IS NOT NULL;

-- Query: the messages of one pitch, in order (tracker, messages screen, reply reading).
CREATE INDEX outreach_messages_pitch_idx ON outreach_messages (pitch_id, id);

-- Query: follow-ups that have fallen due.
CREATE INDEX outreach_messages_due_idx ON outreach_messages (due_at) WHERE status = 'planned';

-- Query: has this address had mail through Kaam this week, across all candidates.
CREATE INDEX outreach_messages_to_email_idx ON outreach_messages (to_email, sent_at)
  WHERE sent_at IS NOT NULL;

-- Query: how many messages a candidate sent in the last 24 hours.
CREATE INDEX outreach_messages_user_sent_idx ON outreach_messages (user_id, sent_at)
  WHERE sent_at IS NOT NULL;

-- A message that came back on a thread Kaam started. Everything here is untrusted text
-- from outside: stored as received, shown escaped, never followed.
CREATE TABLE outreach_replies (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  pitch_id            integer NOT NULL REFERENCES pitches (id),
  user_id             integer NOT NULL REFERENCES users (id),
  -- The message of ours whose thread this arrived on.
  message_id          integer NOT NULL REFERENCES outreach_messages (id),
  provider_message_id varchar(255) NOT NULL,
  from_address        varchar(320) NOT NULL,
  from_name           varchar(200),
  received_at         timestamptz NOT NULL,
  body                text NOT NULL,
  category            varchar(12) NOT NULL,
  -- rule: the mail system's own markers. ai: classified by the AI. candidate: corrected by
  -- the candidate. none: the AI was not available, so it is filed under "other".
  category_source     varchar(10) NOT NULL,
  -- When the candidate first opened the conversation after this arrived.
  seen_at             timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT outreach_replies_provider_unique UNIQUE (user_id, provider_message_id),
  CONSTRAINT outreach_replies_category_valid CHECK (
    category IN ('interested', 'wants_call', 'not_now', 'rejected', 'auto_reply', 'bounce', 'other')
  ),
  CONSTRAINT outreach_replies_source_valid
    CHECK (category_source IN ('rule', 'ai', 'candidate', 'none'))
);

-- Query: the replies of one pitch, oldest first.
CREATE INDEX outreach_replies_pitch_idx ON outreach_replies (pitch_id, received_at);

ALTER TABLE outreach_messages
  ADD CONSTRAINT outreach_messages_reply_fk
  FOREIGN KEY (reply_to_reply_id) REFERENCES outreach_replies (id);

-- The timeline of a pitch. Append-only: rows are never updated, so there is no updated_at.
-- A page view is one row with a time and nothing about who viewed.
CREATE TABLE outreach_events (
  id          integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  pitch_id    integer NOT NULL REFERENCES pitches (id),
  user_id     integer NOT NULL REFERENCES users (id),
  kind        varchar(24) NOT NULL,
  -- A few words of ours (a recipient's name, a stage). Never text from a reply.
  detail      varchar(300),
  message_id  integer REFERENCES outreach_messages (id),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT outreach_events_kind_valid CHECK (
    kind IN ('send_requested', 'sent', 'send_failed', 'follow_up_planned', 'follow_up_drafted',
             'follow_up_approved', 'follow_up_sent', 'follow_up_skipped', 'follow_ups_cancelled',
             'follow_ups_restored', 'reply_received', 'auto_reply_received', 'bounced',
             'reply_sent', 'link_viewed', 'opened_linkedin', 'opened_whatsapp',
             'stage_changed', 'page_turned_off', 'page_turned_on')
  )
);

-- Query: one pitch's timeline, newest first; and its latest page view.
CREATE INDEX outreach_events_pitch_idx ON outreach_events (pitch_id, occurred_at DESC);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_1401_create_outreach.sql', now(), 'kaam-build@localhost');
