import { requireStaff } from '@/lib/auth/staff-request';
import { assertSameOrigin, errorResponse } from '@/lib/http/api';
import { runStaffAction } from '@/modules/staff';
import { exportWaitlist } from '@/modules/waitlist';

/** A POST, so that another site's link cannot start a download, and so that it is on the record. */
export async function POST(request: Request): Promise<Response> {
  const staff = await requireStaff();
  try {
    assertSameOrigin(request);
    const csv = await runStaffAction(staff, { action: 'waitlist.export' }, exportWaitlist);
    const day = new Date().toISOString().slice(0, 10);
    // The mark at the start tells spreadsheets that names are in UTF-8.
    return new Response(`\uFEFF${csv}`, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="waitlist-${day}.csv"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    return errorResponse(error, 'staff.export_failed');
  }
}
