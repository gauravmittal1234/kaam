import { expect, it, vi } from 'vitest';
import { matchedByCompany } from './matched-by-company';

vi.mock('@/modules/matching', () => ({
  listMatchedRoles: async () => [
    { roleId: 1, companyId: 10 },
    { roleId: 2, companyId: 20 },
    { roleId: 3, companyId: 10 },
  ],
}));
vi.mock('@/modules/outreach', () => ({ listAppliedRoleIds: async () => [1, 2] }));

it('leaves out a job already applied to, and a company with no other job', async () => {
  const left = await matchedByCompany(5);
  expect([...left.keys()]).toEqual([10]);
  expect(left.get(10)!.map((role) => role.roleId)).toEqual([3]);
});
