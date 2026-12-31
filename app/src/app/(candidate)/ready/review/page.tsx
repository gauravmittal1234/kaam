import type { Metadata } from 'next';
import { ButtonLink, Card, EmptyState, Frame, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  drawReady,
  getNaukriResume,
  getReady,
  getReadyList,
  listChoices,
  listLeftOut,
} from '@/modules/apply';
import { LookThrough, type LookItem } from '@/modules/apply/components';
import { getCompanyLogos } from '@/modules/companies';
import { Sheet } from '@/modules/resumes/components';
import { missingFirst } from '../set-up';

export const metadata: Metadata = { title: 'Read and apply' };
export const dynamic = 'force-dynamic';

/** Read in one sitting. More than this is not read. */
const AT_ONCE = 10;

export default async function ReviewPage() {
  const user = await requirePageUser('candidate');
  const missing = await missingFirst(user.id);
  const [list, choices, naukri] = missing
    ? [null, [], null]
    : await Promise.all([getReadyList(user.id), listChoices(user.id), getNaukriResume(user.id)]);
  const rows = (list?.rows ?? [])
    .filter((row) => row.state === 'ready' && row.sendsOn && !row.task && !row.isOpened)
    .slice(0, AT_ONCE);
  const logos = await getCompanyLogos(rows.map(({ companyId }) => companyId));
  const items: LookItem[] = [];
  for (const row of rows) {
    const isOnNaukri = row.sendsOn === 'naukri' && naukri?.mode === 'update';
    const [ready, drawn, leftOut] = await Promise.all([
      getReady(user.id, row.roleId),
      drawReady(user.id, row.roleId),
      isOnNaukri ? listLeftOut(user.id, row.roleId) : [],
    ]);
    if (!ready || !drawn || !row.sendsOn) continue;
    items.push({
      roleId: row.roleId,
      version: ready.version,
      site: row.sendsOn,
      title: row.title,
      company: row.companyName,
      logo: logos.get(row.companyId) ?? null,
      where: row.where,
      why: ready.why,
      note: ready.note,
      changes: ready.changes,
      leftOut,
      sheet: <Sheet {...drawn} />,
    });
  }
  return (
    <Stack>
      <Frame kind="single">
        <PageHeader title="Read and apply" back={{ href: '/ready', label: 'Ready to apply' }} />
        {missing ?? (
          <>
            {items.length > 0 && naukri ? (
              <LookThrough
                // What was approved leaves this list, and the screen must still say so.
                key="look"
                items={items}
                choices={choices}
                naukri={naukri}
              />
            ) : (
              <Card data-edge>
                <EmptyState
                  art="jobs"
                  title="Nothing to read"
                  tall
                  action={
                    <ButtonLink href="/ready" variant="primary">
                      See the list
                    </ButtonLink>
                  }
                />
              </Card>
            )}
          </>
        )}
      </Frame>
    </Stack>
  );
}
