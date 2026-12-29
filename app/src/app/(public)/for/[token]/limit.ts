import { clientAddressFrom } from '@/lib/auth/client-address';
import { getConfig } from '@/lib/config';
import { RequestLimiter } from '@/lib/http/limit';

/** Plenty for a person, or an office behind one address. One count for the page and its file. */
const limiter = new RequestLimiter(60);

export const mayAsk = (headers: Pick<Headers, 'get'>): boolean =>
  limiter.allows(clientAddressFrom(headers.get('x-forwarded-for'), getConfig().trustedProxyHops));
