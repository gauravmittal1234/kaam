import https from 'node:https';
import type { LookupFunction } from 'node:net';
import { WebResearchError } from '@/ports/web-research';

/**
 * One https GET with every bound the research reader needs: the connection goes to the
 * address that was checked (never a fresh DNS answer), there is one deadline for the
 * whole exchange, and reading stops the moment the body passes the size limit.
 * Redirects are not followed here; the caller checks each one.
 */

export interface TransportOptions {
  /** The already-checked address to connect to. The URL's host is used for TLS and Host only. */
  address: string;
  family: 4 | 6;
  headers: Record<string, string>;
  signal?: AbortSignal;
  maxBytes: number;
  timeoutMs: number;
  /** Give the body back as bytes, not as text. */
  binary?: boolean;
}

export interface TransportResponse {
  status: number;
  /** Lower-cased header names. */
  headers: Record<string, string | undefined>;
  /** The body as text. Empty unless the status is 2xx, and when bytes were asked for. */
  body: string;
  /** Set only when bytes were asked for and the status is 2xx. */
  bytes?: Uint8Array;
}

export type Transport = (url: string, options: TransportOptions) => Promise<TransportResponse>;

export interface HttpsTransportSettings {
  /** Tests only: trust this certificate authority (a self-signed local server). */
  ca?: string | Buffer;
}

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

export function createHttpsTransport(settings: HttpsTransportSettings = {}): Transport {
  return (url, options) =>
    new Promise<TransportResponse>((resolve, reject) => {
      const { address, family, maxBytes, timeoutMs, signal, binary } = options;
      if (signal?.aborted) {
        reject(new WebResearchError('timeout', 'Reading the page was stopped.'));
        return;
      }
      // Whatever name is asked for, the answer is the address that passed the checks.
      const lookup: LookupFunction = (_hostname, lookupOptions, callback) => {
        if (lookupOptions.all) callback(null, [{ address, family }]);
        else callback(null, address, family);
      };

      let settled = false;
      const finish = (error: WebResearchError | null, response?: TransportResponse) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        request.destroy();
        if (error) reject(error);
        else resolve(response as TransportResponse);
      };
      const onAbort = () =>
        finish(new WebResearchError('timeout', 'Reading the page was stopped.'));

      const request = https.request(url, {
        method: 'GET',
        headers: options.headers,
        lookup,
        // No connection reuse: every request is checked and pinned on its own.
        agent: false,
        ...(settings.ca ? { ca: settings.ca } : {}),
      });
      const timer = setTimeout(
        () =>
          finish(
            new WebResearchError(
              'timeout',
              `The site did not answer in ${Math.round(timeoutMs / 1000)} s.`,
            ),
          ),
        timeoutMs,
      );
      signal?.addEventListener('abort', onAbort, { once: true });

      request.on('error', () =>
        finish(new WebResearchError('unreachable', 'The site could not be reached.')),
      );
      request.on('response', (response) => {
        const status = response.statusCode ?? 0;
        const headers: Record<string, string | undefined> = {};
        for (const [name, value] of Object.entries(response.headers)) {
          headers[name.toLowerCase()] = first(value);
        }
        if (status < 200 || status > 299) {
          finish(null, { status, headers, body: '' });
          return;
        }
        // The request asks for no compression. A body that is compressed anyway would be
        // stored as if it were text, so it is refused.
        const encoding = (headers['content-encoding'] ?? '').trim().toLowerCase();
        if (encoding !== '' && encoding !== 'identity') {
          finish(new WebResearchError('not_text', 'The page is not text.'));
          return;
        }
        const declared = Number(headers['content-length'] ?? '0');
        if (Number.isFinite(declared) && declared > maxBytes) {
          finish(new WebResearchError('too_large', 'The page is too large to read.'));
          return;
        }
        const chunks: Buffer[] = [];
        let received = 0;
        response.on('data', (chunk: Buffer) => {
          received += chunk.length;
          if (received > maxBytes) {
            finish(new WebResearchError('too_large', 'The page is too large to read.'));
            return;
          }
          chunks.push(chunk);
        });
        response.on('end', () => {
          const bytes = Buffer.concat(chunks);
          finish(
            null,
            binary
              ? { status, headers, body: '', bytes }
              : { status, headers, body: bytes.toString('utf8') },
          );
        });
        response.on('error', () =>
          finish(new WebResearchError('unreachable', 'The site stopped answering.')),
        );
        response.on('aborted', () =>
          finish(new WebResearchError('unreachable', 'The site stopped answering.')),
        );
      });
      request.end();
    });
}

/** The real transport. */
export const httpsTransport: Transport = createHttpsTransport();
