import { registerStaffQueue } from '@/modules/staff';
import { invitationReportsQueue } from './staff';

/** Staff are told when a reported invitation waits (see `@/modules/staff`). */
registerStaffQueue(invitationReportsQueue);
