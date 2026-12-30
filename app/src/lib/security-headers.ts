/**
 * Security headers sent with every page. Kept free of Node-only imports so the
 * request proxy can use it.
 */

export function buildCsp({ nonce, isDev }: { nonce: string; isDev: boolean }): string {
  const directives = [
    `default-src 'self'`,
    // 'strict-dynamic' lets the nonced Next.js bootstrap load its own chunks.
    // The development server needs eval for React's debugging tools.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    // The development server injects styles inline for hot reloading.
    isDev ? `style-src 'self' 'unsafe-inline'` : `style-src 'self' 'nonce-${nonce}'`,
    `img-src 'self' blob: data:`,
    `font-src 'self'`,
    `connect-src 'self'`,
    `media-src 'self' blob:`,
    `object-src 'none'`,
    `base-uri 'self'`,
    // Razorpay's payment page is opened by posting a form to it (`@/adapters/payments/razorpay`).
    `form-action 'self' https://api.razorpay.com`,
    `frame-ancestors 'none'`,
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ];
  return directives.join('; ');
}

/**
 * For the public job pages, which are plain documents with the website's own files: nothing
 * written into the page may run, not even with a nonce.
 */
export const DOCUMENT_CSP = [
  `default-src 'none'`,
  `script-src 'self'`,
  `style-src 'self'`,
  `img-src 'self' data:`,
  `font-src 'self'`,
  `connect-src 'self'`,
  `base-uri 'self'`,
  `form-action 'self'`,
  `frame-ancestors 'none'`,
].join('; ');

/** Headers that do not change per request. */
export function securityHeaders({ isDev }: { isDev: boolean }): [string, string][] {
  const headers: [string, string][] = [
    ['X-Content-Type-Options', 'nosniff'],
    ['Referrer-Policy', 'strict-origin-when-cross-origin'],
    ['X-Frame-Options', 'DENY'],
    [
      'Permissions-Policy',
      // Microphone, the browser's own sharing window and the awake screen: interview notes, for
      // Rolish's own pages only.
      'camera=(), geolocation=(), payment=(), usb=(), microphone=(self), display-capture=(self), screen-wake-lock=(self)',
    ],
    ['Cross-Origin-Opener-Policy', 'same-origin'],
  ];
  if (!isDev) headers.push(['Strict-Transport-Security', 'max-age=31536000; includeSubDomains']);
  return headers;
}
