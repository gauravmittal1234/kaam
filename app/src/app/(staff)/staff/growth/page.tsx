import { PageHeader, Stack } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { listGrowthWeeks } from '@/modules/growth';
import { GrowthLoops } from '@/modules/growth/components';

/** Whether Rolish brings its own people, by week. Counts only: nobody can be found from here. */
export default async function StaffGrowthPage() {
  await requireStaff();
  const weeks = await listGrowthWeeks();
  return (
    <Stack>
      <PageHeader
        title="Growth"
        subtitle="What each loop brought, by week, from Monday to Sunday in India. Counts only, never who."
      />
      <GrowthLoops weeks={weeks} />
    </Stack>
  );
}
