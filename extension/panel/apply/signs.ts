import { all, isSeen, one, textOf } from './dom';
import type { Stop } from './recipe';

/**
 * Signs that only the person can go on. They are looked for, never worked around: no CAPTCHA is
 * touched, no code is typed, nothing is hidden from the site.
 */

/**
 * A check that asks for a person. The small badge in the corner of many pages asks nothing: the
 * site scores the visit by itself, sees a tool at work if it looks, and we leave it alone.
 */
export function captcha(): boolean {
  for (const frame of all<HTMLIFrameElement>('iframe')) {
    if (!isSeen(frame)) continue;
    const { src } = frame;
    const { width, height } = frame.getBoundingClientRect();
    if (/\/recaptcha\/.*\/bframe/.test(src)) return true;
    if (/\/recaptcha\/.*\/anchor/.test(src) && width > 280 && height > 70) return true;
    if (/hcaptcha\.com/.test(src)) return true;
    if (
      /challenges\.cloudflare\.com|arkoselabs\.com|funcaptcha\.com|geo\.captcha-delivery/.test(src)
    )
      return true;
  }
  return all<HTMLInputElement>('input:not([type=hidden])').some(
    (it) => /captcha/i.test(`${it.name} ${it.id} ${it.placeholder}`) && isSeen(it),
  );
}

export function code(): boolean {
  return all<HTMLInputElement>('input:not([type=hidden])').some(
    (it) =>
      (it.autocomplete === 'one-time-code' ||
        /\b(otp|one.?time|security.?(code|input)|verification.?code)/i.test(
          `${it.name} ${it.id} ${it.placeholder} ${it.getAttribute('aria-label') ?? ''}`,
        )) &&
      isSeen(it),
  );
}

export const signIn = (): boolean =>
  all<HTMLInputElement>('input[type=password]').some(isSeen) ||
  /^\/(nlogin|login|signin|sign-in)(\/|$)/.test(location.pathname);

const LIMIT =
  /reached (the|your) (maximum|limit|daily limit|application limit|monthly limit)|daily (quota|limit) (has been |is )?(expired|over|reached|exceeded)|too many (requests|applications)|unusual (activity|traffic)|(account|profile) (has been |is )?(temporarily )?(restricted|suspended|blocked)|you have been blocked|access denied/;
const PERSON =
  /verify (that )?you are (a )?human|are you a (robot|human)|checking your browser|just a moment/;

/**
 * What the page says of itself: headings, alerts and dialogs. Not the text of the job, which may
 * well be about "unusual activity". A page with next to nothing on it is read whole.
 */
export function announced(): string {
  const parts = all('h1,h2,[role=alert],[role=alertdialog],[role=dialog],[aria-live=assertive]')
    .filter(isSeen)
    .map(textOf);
  const whole = document.body?.innerText ?? '';
  return [document.title, ...parts, whole.length < 1200 ? whole : '']
    .join(' . ')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}.]+/gu, ' ');
}

export function stopSign(): Stop | null {
  const said = announced();
  if (LIMIT.test(said)) return { reason: 'blocked' };
  if (captcha() || PERSON.test(said)) return { reason: 'captcha' };
  if (signIn()) return { reason: 'sign_in' };
  if (code()) return { reason: 'captcha', detail: 'code' };
  return null;
}

/** Fields that the page itself marks as not right. */
export const wrongFields = (form: HTMLElement): HTMLElement[] =>
  all<HTMLInputElement>('input:invalid,select:invalid,textarea:invalid', form).filter(
    (it) => it.type !== 'file' && it.type !== 'hidden',
  );

export const hasText = (where: string, words: RegExp): string | null => {
  const found = one(where);
  return found && isSeen(found) && words.test(textOf(found)) ? textOf(found) : null;
};
