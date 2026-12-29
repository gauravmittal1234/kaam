import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

const THEIRS = '(SELECT id FROM pitches WHERE user_id = $1)';

/** A deleted account: every pitch, its drafts, what was checked in them and who they were for. */
registerEraseStep('pitch', ({ userId }) =>
  runForPerson(userId, [
    `DELETE FROM pitch_own_drafts WHERE pitch_id IN ${THEIRS}`,
    'DELETE FROM writer_choices WHERE user_id = $1',
    `DELETE FROM pitch_claims WHERE pitch_id IN ${THEIRS}`,
    `DELETE FROM pitch_document_versions WHERE pitch_id IN ${THEIRS}`,
    `DELETE FROM pitch_recipients WHERE pitch_id IN ${THEIRS}`,
    'DELETE FROM pitch_runs WHERE user_id = $1',
    'DELETE FROM pitches WHERE user_id = $1',
  ]),
);
