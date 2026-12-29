import { closeDb, getPool } from '@/lib/db';
import { setUpApplicationWorld } from '@/test/applications';
import { markCompanyReviewed, moveStage } from '@/modules/hiring';
const main = async () => {
  const w = await setUpApplicationWorld();
  await markCompanyReviewed(w.priya.companyId, true);
  await moveStage(w.priya.actor, w.applicationId, 'not_moving_forward');
  const r = await getPool().query('SELECT page_token, page_candidate_name, page_company_name FROM pitch_outreach');
  const u = await getPool().query('SELECT id,email,display_name,kind FROM users');
  console.log(r.rows, u.rows, w.applicationId, w.pitchId);
  await closeDb();
};
main();
