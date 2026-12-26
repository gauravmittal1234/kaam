import type { Pool } from 'pg';
import { getPool } from '@/lib/db';

/** Refuse to run destructive test helpers against anything but a test database. */
export async function assertTestDatabase(pool: Pool = getPool()): Promise<void> {
  const { rows } = await pool.query<{ name: string }>('SELECT current_database() AS name');
  const name = rows[0]?.name ?? '';
  if (!name.endsWith('_test')) {
    throw new Error(
      `Refusing to run tests against database "${name}": its name must end in _test.`,
    );
  }
}

const TABLES = [
  'notetaker_points',
  'notetaker_segments',
  'notetaker_chunks',
  'notetaker_sessions',
  'notetaker_usage',
  'notetaker_tokens',
  'notetaker_pairing_failures',
  'notetaker_pairing_codes',
  'insider_reports',
  'insider_feedback',
  'insider_sessions',
  'insider_availability_changes',
  'insider_availability',
  'insider_profiles',
  'dev_payments',
  'ledger_entries',
  'ledger_transactions',
  'group_blocks',
  'group_takedowns',
  'group_reports',
  'group_comments',
  'group_posts',
  'group_invites',
  'group_members',
  'groups',
  'group_profiles',
  'connection_usage',
  'connection_sort_runs',
  'connections',
  'connection_imports',
  'application_messages',
  'application_notes',
  'application_events',
  'applications',
  'posted_role_skills',
  'posted_roles',
  'held_companies',
  'work_email_codes',
  'hiring_profiles',
  'mail_send_attempts',
  'dev_mailbox_messages',
  'outreach_events',
  'outreach_replies',
  'outreach_messages',
  'pitch_outreach',
  'do_not_contact_entries',
  'pitch_recipients',
  'pitch_claims',
  'pitch_document_versions',
  'pitch_runs',
  'pitches',
  'candidate_match_summaries',
  'role_matches',
  'role_sync_runs',
  'role_locations',
  'roles',
  'company_fact_sources',
  'company_research_pages',
  'company_research_runs',
  'voice_intros',
  'candidate_private_pay',
  'candidate_preference_items',
  'candidate_preferences',
  'candidate_skills',
  'education_entries',
  'experience_highlights',
  'experience_entries',
  'candidate_profiles',
  'resume_files',
  'audit_logs',
  'sessions',
  'login_codes',
  'jobs',
  'dev_mail',
  'users',
  'companies',
];

/** Empty every application table. Test database only. */
export async function resetDatabase(pool: Pool = getPool()): Promise<void> {
  await assertTestDatabase(pool);
  await pool.query(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`);
}
