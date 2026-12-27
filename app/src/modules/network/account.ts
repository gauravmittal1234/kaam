import { inSqlTransaction } from '@/lib/db/tx';
import { registerEraseStep } from '@/modules/account-deletion';
import { removeEverything, removeUsage } from './queries';

/** A deleted account: the people in the file they uploaded. This file only erases, and exports nothing. */
registerEraseStep('network', ({ userId }) =>
  inSqlTransaction(async (tx) => {
    await removeEverything(tx, userId);
    await removeUsage(tx, userId);
  }),
);
