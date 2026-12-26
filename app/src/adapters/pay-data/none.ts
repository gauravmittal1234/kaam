import type { LicensedPayRange, PayDataPort } from '@/ports/pay-data';

/** No licensed pay source. It answers "nothing", which is the truth, and never guesses. */
export class NoPayData implements PayDataPort {
  async findRange(): Promise<LicensedPayRange | null> {
    return null;
  }
}
