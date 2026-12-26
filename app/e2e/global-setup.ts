import { Pool } from 'pg';
import { runMigrations } from '../src/lib/db/migrate';

const EMPTY_TABLES =
  'TRUNCATE notetaker_points, notetaker_segments, notetaker_chunks, notetaker_sessions, notetaker_usage, notetaker_tokens, notetaker_pairing_failures, notetaker_pairing_codes, insider_reports, insider_feedback, insider_sessions, insider_availability_changes, insider_availability, insider_profiles, dev_payments, ledger_entries, ledger_transactions, group_blocks, group_takedowns, group_reports, group_comments, group_posts, group_invites, group_members, groups, group_profiles, connection_usage, connection_sort_runs, connections, connection_imports, application_messages, application_notes, application_events, applications, posted_role_skills, posted_roles, held_companies, work_email_codes, hiring_profiles, mail_send_attempts, dev_mailbox_messages, outreach_events, outreach_replies, outreach_messages, pitch_outreach, do_not_contact_entries, pitch_recipients, pitch_claims, pitch_document_versions, pitch_runs, pitches, candidate_match_summaries, role_matches, role_sync_runs, role_locations, roles, company_fact_sources, company_research_pages, company_research_runs, voice_intros, candidate_private_pay, candidate_preference_items, candidate_preferences, candidate_skills, education_entries, experience_highlights, experience_entries, candidate_profiles, resume_files, audit_logs, sessions, login_codes, jobs, dev_mail, users, companies RESTART IDENTITY CASCADE';

/**
 * The worker is started before this runs, and its first queries can lock the same tables
 * in another order. PostgreSQL then stops this statement with a deadlock, having changed
 * nothing, so it is run again. Any other error is a real one.
 */
async function emptyTables(pool: Pool): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await pool.query(EMPTY_TABLES);
      return;
    } catch (error) {
      if ((error as { code?: string }).code !== '40P01' || attempt === 5) throw error;
    }
  }
}

/** Migrate and empty the test database before the browser tests. */
export default async function globalSetup(): Promise<void> {
  const connectionString = process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test';
  const pool = new Pool({ connectionString });
  try {
    const { rows } = await pool.query<{ name: string }>('SELECT current_database() AS name');
    if (!rows[0]?.name.endsWith('_test'))
      throw new Error('End-to-end tests need a database whose name ends in _test.');
    await runMigrations(pool);
    await emptyTables(pool);
  } finally {
    await pool.end();
  }
}
