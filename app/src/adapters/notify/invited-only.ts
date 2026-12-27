import { getLogger } from '@/lib/logger';
import type { Notice, NotifyPort } from '@/ports/notify';

/**
 * Sends only to invited addresses. Anyone else's notice is dropped without an error, so the
 * sign-in form answers a stranger exactly as it answers an invited person.
 */
export class InvitedOnlyNotify implements NotifyPort {
  constructor(
    private readonly inner: NotifyPort,
    private readonly invited: ReadonlySet<string>,
  ) {}

  async send(notice: Notice): Promise<void> {
    if (!this.invited.has(notice.to.trim().toLowerCase())) {
      getLogger().info('notify.withheld_private');
      return;
    }
    await this.inner.send(notice);
  }
}
