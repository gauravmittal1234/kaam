import { getConfig } from '@/lib/config';
import { sqlPool } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { boardAddress, JOB_BOARDS, type JobBoard } from '@/lib/job-boards';
import { enqueueUnique } from '@/lib/jobs/queue';
import { syncJobFor } from '@/modules/roles';

/**
 * Job boards that told us to stay away, for staff. Nothing asks such a board again by itself:
 * a person does, once, by pressing "Try again". Another refusal stops it again.
 */

export interface StoppedBoard {
  companyId: number;
  name: string;
  /** "Oracle Recruiting". */
  system: string;
  address: string;
  reason: string;
  /** Every board of this system waits, not only this one. */
  stopsFamily: boolean;
  since: Date;
}

/** A stop is about one address: once the company has another board, it says nothing any more. */
const STOPPED = `FROM board_stops s INNER JOIN companies c
  ON c.id = s.company_id AND c.deleted_at IS NULL
  AND s.board = c.board_provider || '/' || c.board_token`;

export async function listStoppedBoards(): Promise<StoppedBoard[]> {
  const { rows } = await sqlPool().query<{
    id: number;
    name: string;
    provider: JobBoard;
    token: string;
    reason: string;
    stopsFamily: boolean;
    since: Date;
  }>(
    `SELECT c.id, c.name, c.board_provider AS provider, c.board_token AS token, s.reason,
       s.stops_family AS "stopsFamily",
       s.updated_at AS since
     ${STOPPED} ORDER BY s.updated_at DESC, c.id LIMIT 200`,
  );
  return rows.map(({ id, provider, token, ...row }) => ({
    ...row,
    companyId: id,
    system: JOB_BOARDS[provider].name,
    address: boardAddress(provider, token),
  }));
}

/** 'waiting': its kind of board is switched off, so it is read once that is on. */
export async function tryBoardAgain(companyId: number): Promise<'queued' | 'waiting'> {
  const { rows } = await sqlPool().query<{ provider: JobBoard }>(
    `DELETE FROM board_stops WHERE company_id = (SELECT c.id ${STOPPED} WHERE c.id = $1)
     RETURNING (SELECT board_provider FROM companies WHERE id = $1) AS provider`,
    [companyId],
  );
  const provider = rows[0]?.provider;
  if (!provider) throw errors.conflict('This board is not stopped any more.');
  if (!getConfig().jobSources.includes(provider)) return 'waiting';
  await enqueueUnique(syncJobFor(provider), { companyId }, { maxAttempts: 1 });
  return 'queued';
}
