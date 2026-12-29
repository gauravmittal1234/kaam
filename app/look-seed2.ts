import { closeDb, getPool } from '@/lib/db';
import { postRole } from '@/modules/hiring';
import { getOwnInviteCode, getRoleShare } from '@/modules/growth';
const main = async () => {
  const priya = { userId: 101, companyId: 100 };
  const base = { workMode: 'hybrid', location: 'Bengaluru', description: 'Small shops take payments with us every day.\n\nWhat you will do\n- Own the checkout, from the first tap to the receipt\n- Decide what we test next, with the payments team\n- Talk to five shops a week\n\nWhat we look for\n- You have shipped a payments product\n- You write clearly', skills: ['Payments','SQL','Pricing'], experienceMinYears: 5, experienceMaxYears: 9, payMinInr: 3000000, payMaxInr: 4500000, applyMethod: 'kaam', applyLink: null };
  const a = await postRole(priya, { ...base, title: 'Product Manager, Checkout' });
  const b = await postRole(priya, { ...base, title: 'Staff Engineer, Ledger and Reconciliation for Small Merchants', location: 'Pune' });
  const s = await getRoleShare(priya, b.roleId);
  const ravi = { userId: 102, companyId: 100 };
  await getRoleShare(ravi, b.roleId);
  await getPool().query(`UPDATE role_shares SET shared_at=now() WHERE role_id=$1`, [b.roleId]);
  await getPool().query(`INSERT INTO role_share_visits(share_id,visited_at) SELECT id, now() FROM role_shares, generate_series(1,37) WHERE user_id=101 AND role_id=$1`, [b.roleId]);
  await getPool().query(`INSERT INTO role_share_visits(share_id,visited_at) SELECT id, now() FROM role_shares, generate_series(1,12) WHERE user_id=102 AND role_id=$1`, [b.roleId]);
  await getPool().query(`INSERT INTO role_share_arrivals(share_id,role_id,arrived_at,applied_at) SELECT id, role_id, now(), now() FROM role_shares, generate_series(1,4) WHERE user_id=101 AND role_id=$1`, [b.roleId]);
  console.log(a, b, s?.code, await getOwnInviteCode(100));
  await closeDb();
};
main();
