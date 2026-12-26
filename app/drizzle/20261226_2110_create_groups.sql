-- Migration: 20261226_2110_create_groups
-- Author: kaam-build
-- Database: postgres/primary
-- Purpose: Candidate groups: members, invite links, text posts and comments, reports, takedowns, blocks
-- Rollback: DROP TABLE group_blocks; DROP TABLE group_takedowns; DROP TABLE group_reports; DROP TABLE group_comments; DROP TABLE group_posts; DROP TABLE group_invites; DROP TABLE group_members; DROP TABLE groups; DROP TABLE group_profiles;

-- Groups are for candidates. No hiring-side code reads any table in this file, and none may.

-- How a candidate appears to other group members: a name they choose. Their email,
-- employer and pay are never shown in a group.
CREATE TABLE group_profiles (
  id              integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  user_id         integer NOT NULL REFERENCES users (id),
  display_name    varchar(40) NOT NULL,
  -- The "new activity in your groups" notice, at most once a day.
  is_digest_on    boolean NOT NULL DEFAULT true,
  last_digest_at  timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT group_profiles_user_unique UNIQUE (user_id)
);

CREATE TABLE groups (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  -- Untrusted text typed by a candidate. Shown escaped.
  name                varchar(80) NOT NULL,
  description         varchar(500) NOT NULL DEFAULT '',
  -- From a fixed list kept in the code; at most five.
  topics              varchar(30)[] NOT NULL DEFAULT '{}',
  -- open: any candidate can join. invite: only with an invite link.
  join_mode           varchar(10) NOT NULL,
  created_by_user_id  integer NOT NULL REFERENCES users (id),
  -- The newest post or comment; drives the unread mark and the order of lists.
  last_activity_at    timestamptz NOT NULL DEFAULT now(),
  -- Set by a platform takedown: the group is hidden from everyone at once.
  taken_down_at       timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  -- Set when the last member leaves.
  deleted_at          timestamptz,
  CONSTRAINT groups_join_mode_valid CHECK (join_mode IN ('open', 'invite')),
  CONSTRAINT groups_topics_few CHECK (cardinality(topics) <= 5)
);

-- Query: open groups a candidate can join, most recently active first.
CREATE INDEX groups_open_idx ON groups (last_activity_at DESC, id)
  WHERE join_mode = 'open' AND deleted_at IS NULL AND taken_down_at IS NULL;

-- One row per person per group, kept when they leave or are removed (a removed member
-- cannot come back). "Member now" means left_at and removed_at are both empty.
CREATE TABLE group_members (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  group_id            integer NOT NULL REFERENCES groups (id),
  user_id             integer NOT NULL REFERENCES users (id),
  role                varchar(10) NOT NULL DEFAULT 'member',
  joined_at           timestamptz NOT NULL DEFAULT now(),
  -- Everything up to here has been seen by this member.
  last_read_at        timestamptz NOT NULL DEFAULT now(),
  left_at             timestamptz,
  removed_at          timestamptz,
  removed_by_user_id  integer REFERENCES users (id),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT group_members_unique UNIQUE (group_id, user_id),
  CONSTRAINT group_members_role_valid CHECK (role IN ('owner', 'moderator', 'member'))
);

-- Query: the groups one candidate is in.
CREATE INDEX group_members_user_idx ON group_members (user_id) WHERE left_at IS NULL AND removed_at IS NULL;

-- An invite link is /groups/join/<token>. Only the SHA-256 of the token is kept, so the
-- link cannot be read back out of the database. The token is 256 random bits and says
-- nothing about anyone.
CREATE TABLE group_invites (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  group_id            integer NOT NULL REFERENCES groups (id),
  token_hash          char(64) NOT NULL,
  created_by_user_id  integer NOT NULL REFERENCES users (id),
  expires_at          timestamptz,
  revoked_at          timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT group_invites_token_unique UNIQUE (token_hash)
);

-- Query: one group's invite links.
CREATE INDEX group_invites_group_idx ON group_invites (group_id, id);

-- Text and links only. `body` is untrusted text: shown escaped, never as HTML. A removed
-- post keeps its body, out of every view, until purge_after (180 days), when a job blanks it.
CREATE TABLE group_posts (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  group_id            integer NOT NULL REFERENCES groups (id),
  author_user_id      integer NOT NULL REFERENCES users (id),
  body                varchar(4000) NOT NULL,
  -- A role the author chose to share. Only a link to the role; nothing about a person.
  shared_role_id      integer REFERENCES roles (id),
  edited_at           timestamptz,
  removed_at          timestamptz,
  removed_by          varchar(10),
  removed_by_user_id  integer REFERENCES users (id),
  removal_reason      varchar(30),
  purge_after         timestamptz,
  purged_at           timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT group_posts_removed_by_valid CHECK (
    removed_by IS NULL OR removed_by IN ('author', 'moderator', 'platform')),
  CONSTRAINT group_posts_removed_fits CHECK ((removed_at IS NULL) = (removed_by IS NULL))
);

-- Query: one group's posts, newest first, a page at a time; recent posts across a member's groups.
CREATE INDEX group_posts_group_idx ON group_posts (group_id, id DESC);
-- Query: how many posts one person wrote in the last 24 hours.
CREATE INDEX group_posts_author_idx ON group_posts (author_user_id, created_at);
-- Query: removed posts whose 180 days are over.
CREATE INDEX group_posts_purge_idx ON group_posts (purge_after) WHERE purge_after IS NOT NULL AND purged_at IS NULL;

CREATE TABLE group_comments (
  id                  integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  post_id             integer NOT NULL REFERENCES group_posts (id),
  group_id            integer NOT NULL REFERENCES groups (id),
  author_user_id      integer NOT NULL REFERENCES users (id),
  body                varchar(2000) NOT NULL,
  edited_at           timestamptz,
  removed_at          timestamptz,
  removed_by          varchar(10),
  removed_by_user_id  integer REFERENCES users (id),
  removal_reason      varchar(30),
  purge_after         timestamptz,
  purged_at           timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT group_comments_removed_by_valid CHECK (
    removed_by IS NULL OR removed_by IN ('author', 'moderator', 'platform')),
  CONSTRAINT group_comments_removed_fits CHECK ((removed_at IS NULL) = (removed_by IS NULL))
);

-- Query: one post's comments, oldest first.
CREATE INDEX group_comments_post_idx ON group_comments (post_id, id);
-- Query: how many comments one person wrote in the last 24 hours.
CREATE INDEX group_comments_author_idx ON group_comments (author_user_id, created_at);
-- Query: removed comments whose 180 days are over.
CREATE INDEX group_comments_purge_idx ON group_comments (purge_after) WHERE purge_after IS NOT NULL AND purged_at IS NULL;

-- A member's complaint about a post, a comment or a member. The reporter is never shown
-- to the group's moderators or to the person reported.
CREATE TABLE group_reports (
  id                       integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  group_id                 integer NOT NULL REFERENCES groups (id),
  reporter_user_id         integer NOT NULL REFERENCES users (id),
  target_kind              varchar(10) NOT NULL,
  post_id                  integer REFERENCES group_posts (id),
  comment_id               integer REFERENCES group_comments (id),
  member_user_id           integer REFERENCES users (id),
  category                 varchar(30) NOT NULL,
  -- The reporter's own words. Untrusted text; blanked with the content at purge.
  details                  varchar(1000),
  -- 1: must be acted on within 2 or 3 hours. 2: within 36 hours. 3: within 7 days.
  priority                 smallint NOT NULL,
  -- When the complaint must be acknowledged (24 hours) and acted on (by category).
  ack_due_at               timestamptz NOT NULL,
  due_at                   timestamptz NOT NULL,
  acknowledged_at          timestamptz,
  -- Who acknowledged it for the platform: a staff label, not a user of the app.
  acknowledged_by          varchar(80),
  resolved_at              timestamptz,
  resolution               varchar(20),
  resolved_by_user_id      integer REFERENCES users (id),
  resolved_by_staff        varchar(80),
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT group_reports_target_kind_valid CHECK (target_kind IN ('post', 'comment', 'member')),
  CONSTRAINT group_reports_target_fits CHECK (
    (target_kind = 'post' AND post_id IS NOT NULL AND comment_id IS NULL AND member_user_id IS NULL)
    OR (target_kind = 'comment' AND comment_id IS NOT NULL AND post_id IS NULL AND member_user_id IS NULL)
    OR (target_kind = 'member' AND member_user_id IS NOT NULL AND post_id IS NULL AND comment_id IS NULL)),
  CONSTRAINT group_reports_priority_valid CHECK (priority BETWEEN 1 AND 3),
  CONSTRAINT group_reports_resolution_valid CHECK (
    resolution IS NULL OR resolution IN ('content_removed', 'member_removed', 'no_action')),
  CONSTRAINT group_reports_resolved_fits CHECK ((resolved_at IS NULL) = (resolution IS NULL))
);

-- Query: the open queue, most urgent first (platform), and one group's open reports (moderators).
CREATE INDEX group_reports_open_idx ON group_reports (priority, created_at) WHERE resolved_at IS NULL;
CREATE INDEX group_reports_group_idx ON group_reports (group_id, id);
-- Query: how many reports one person made in the last 24 hours.
CREATE INDEX group_reports_reporter_idx ON group_reports (reporter_user_id, created_at);

-- What the platform took down, who did it, when and why. Append-only, so no updated_at.
CREATE TABLE group_takedowns (
  id           integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  group_id     integer NOT NULL REFERENCES groups (id),
  target_kind  varchar(10) NOT NULL,
  post_id      integer REFERENCES group_posts (id),
  comment_id   integer REFERENCES group_comments (id),
  reason_code  varchar(30) NOT NULL,
  -- For example a court order's number. Typed by staff.
  reference    varchar(200),
  -- A staff label, not a user of the app.
  actor_label  varchar(80) NOT NULL,
  report_id    integer REFERENCES group_reports (id),
  -- When the order or complaint reached us, and when the content was hidden.
  received_at  timestamptz NOT NULL,
  acted_at     timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT group_takedowns_target_kind_valid CHECK (target_kind IN ('post', 'comment', 'group')),
  CONSTRAINT group_takedowns_target_fits CHECK (
    (target_kind = 'post' AND post_id IS NOT NULL AND comment_id IS NULL)
    OR (target_kind = 'comment' AND comment_id IS NOT NULL AND post_id IS NULL)
    OR (target_kind = 'group' AND post_id IS NULL AND comment_id IS NULL))
);

-- Query: the takedown record of one group.
CREATE INDEX group_takedowns_group_idx ON group_takedowns (group_id, id);

-- "Hide this person's posts from me." Applies in every group.
CREATE TABLE group_blocks (
  id               integer GENERATED ALWAYS AS IDENTITY (START WITH 100) PRIMARY KEY,
  blocker_user_id  integer NOT NULL REFERENCES users (id),
  blocked_user_id  integer NOT NULL REFERENCES users (id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  deleted_at       timestamptz,
  CONSTRAINT group_blocks_unique UNIQUE (blocker_user_id, blocked_user_id),
  CONSTRAINT group_blocks_not_self CHECK (blocker_user_id <> blocked_user_id)
);

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261226_2110_create_groups.sql', now(), 'kaam-build@localhost');
