import type { Config } from '@/lib/config';
import { SESSION_TTL_MS } from './sessions';

export interface SessionCookie {
  name: string;
  options: {
    httpOnly: true;
    sameSite: 'lax';
    secure: boolean;
    path: '/';
    maxAge: number;
  };
}

/**
 * The session cookie's name and attributes. In production it is Secure and uses the
 * `__Host-` prefix, which browsers only accept over HTTPS, for this host, with path "/".
 */
export function sessionCookie(config: Config): SessionCookie {
  return {
    name: config.isProduction ? '__Host-kaam_session' : 'kaam_session',
    options: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
      path: '/',
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
    },
  };
}
