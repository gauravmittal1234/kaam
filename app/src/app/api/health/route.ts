import { getPool } from '@/lib/db';
import { getLogger } from '@/lib/logger';

export const dynamic = 'force-dynamic';

/** For the server's own check after an update, and for a monitor: can the app answer, and reach its database? */
export async function GET(): Promise<Response> {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    await getPool().query('SELECT 1');
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    getLogger().error('health.database_unreachable', { err: error });
    return Response.json({ ok: false }, { status: 503, headers });
  }
}
