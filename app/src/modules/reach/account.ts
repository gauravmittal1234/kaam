import { registerEraseStep, runForPerson } from '@/modules/account-deletion';

const COMPANIES = '(SELECT id FROM companies WHERE is_private AND created_by_user_id = $1)';
const ROLES = '(SELECT id FROM roles WHERE owner_user_id = $1)';

/** A deleted account: the jobs they added, the people on them, and the companies only they named. */
registerEraseStep('reach', ({ userId }) =>
  runForPerson(userId, [
    'DELETE FROM job_people WHERE user_id = $1',
    'DELETE FROM job_sources WHERE user_id = $1',
    `DELETE FROM role_locations WHERE role_id IN ${ROLES}`,
    'DELETE FROM roles WHERE owner_user_id = $1',
    `DELETE FROM company_research_pages WHERE company_id IN ${COMPANIES}`,
    `DELETE FROM company_research_runs WHERE company_id IN ${COMPANIES}`,
    `DELETE FROM company_people WHERE company_id IN ${COMPANIES}`,
    `DELETE FROM company_people_lookups WHERE company_id IN ${COMPANIES}`,
    `DELETE FROM removed_company_people WHERE company_id IN ${COMPANIES}`,
    `DELETE FROM company_logos WHERE company_id IN ${COMPANIES}`,
    'DELETE FROM companies WHERE is_private AND created_by_user_id = $1',
    'DELETE FROM job_read_usage WHERE user_id = $1',
  ]),
);
