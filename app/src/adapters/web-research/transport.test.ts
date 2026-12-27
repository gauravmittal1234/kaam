import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LiveWebResearch } from './live';
import { createHttpsTransport, httpsTransport, type TransportOptions } from './transport';

/**
 * The real node:https transport against an https server started here, on this machine,
 * with a certificate made for the test. No outside network is touched: the host name in
 * the URL is never looked up, because the transport connects to the address it is given.
 */

const hasOpenssl = spawnSync('openssl', ['version']).status === 0;
// A name that resolves nowhere: reaching the server proves the pinned address was used.
const HOST = 'pinned.rolish-research.example.test';

describe.skipIf(!hasOpenssl)('https transport against a local server', () => {
  let dir: string;
  let server: https.Server;
  let port: number;
  let ca: Buffer;
  const seen: { host: string | undefined; url: string | undefined; encoding: unknown }[] = [];
  let streamClosedEarly = false;

  const options = (changes: Partial<TransportOptions> = {}): TransportOptions => ({
    address: '127.0.0.1',
    family: 4,
    headers: { 'User-Agent': 'RolishResearchTest/0', 'Accept-Encoding': 'identity' },
    maxBytes: 1024 * 1024,
    timeoutMs: 5000,
    ...changes,
  });

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'rolish-tls-'));
    const key = path.join(dir, 'key.pem');
    const cert = path.join(dir, 'cert.pem');
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-keyout',
        key,
        '-out',
        cert,
        '-days',
        '1',
        '-subj',
        `/CN=${HOST}`,
        '-addext',
        `subjectAltName=DNS:${HOST}`,
      ],
      { stdio: 'ignore' },
    );
    ca = readFileSync(cert);
    server = https.createServer({ key: readFileSync(key), cert: ca }, (request, response) => {
      seen.push({
        host: request.headers.host,
        url: request.url,
        encoding: request.headers['accept-encoding'],
      });
      if (request.url === '/page') {
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        response.end('<title>Local</title><p>नमस्ते from the local server</p>');
        return;
      }
      if (request.url === '/picture') {
        response.writeHead(200, { 'Content-Type': 'image/png' });
        response.end(Buffer.from([0x89, 0x00, 0xff, 0xfe]));
        return;
      }
      if (request.url === '/moved') {
        response.writeHead(302, { Location: '/page' });
        response.end('ignored');
        return;
      }
      if (request.url === '/declared-large') {
        response.writeHead(200, { 'Content-Type': 'text/html', 'Content-Length': '5000000' });
        response.write('x');
        return;
      }
      if (request.url === '/endless') {
        // No declared length: only counting what arrives can stop this.
        response.writeHead(200, { 'Content-Type': 'text/html' });
        const block = Buffer.alloc(64 * 1024, 'a');
        const timer = setInterval(() => response.write(block), 5);
        response.on('close', () => {
          clearInterval(timer);
          streamClosedEarly = true;
        });
        return;
      }
      if (request.url === '/gzipped' || request.url === '/identity') {
        const gz = request.url === '/gzipped';
        response.writeHead(200, {
          'Content-Type': 'text/html',
          'Content-Encoding': gz ? 'gzip' : 'identity',
        });
        response.end(gz ? gzipSync('<p>compressed all the same</p>') : '<p>plain</p>');
        return;
      }
      if (request.url === '/silent') return; // never answers
      response.writeHead(404);
      response.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    server?.closeAllConnections();
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it('connects to the pinned address, not to wherever the name points', async () => {
    const transport = createHttpsTransport({ ca });
    const response = await transport(`https://${HOST}:${port}/page`, options());
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(response.body).toContain('नमस्ते from the local server');
    expect(seen.at(-1)).toMatchObject({
      host: `${HOST}:${port}`,
      url: '/page',
      encoding: 'identity',
    });
  });

  it('gives a picture back byte for byte when bytes are asked for', async () => {
    const transport = createHttpsTransport({ ca });
    const url = `https://${HOST}:${port}/picture`;
    const response = await transport(url, { ...options(), binary: true });
    expect(response.body).toBe('');
    expect([...(response.bytes ?? [])]).toEqual([0x89, 0x00, 0xff, 0xfe]);
    const limited = transport(url, { ...options(), binary: true, maxBytes: 3 });
    await expect(limited).rejects.toMatchObject({ kind: 'too_large' });
  });

  it('checks the certificate against the name in the URL', async () => {
    // Without the test authority the self-signed certificate is refused.
    await expect(httpsTransport(`https://${HOST}:${port}/page`, options())).rejects.toMatchObject({
      kind: 'unreachable',
    });
    // With it, a different name on the same address is still refused.
    const transport = createHttpsTransport({ ca });
    await expect(
      transport(`https://other.example.test:${port}/page`, options()),
    ).rejects.toMatchObject({ kind: 'unreachable' });
  });

  it('does not follow redirects, and returns no body for them', async () => {
    const transport = createHttpsTransport({ ca });
    const response = await transport(`https://${HOST}:${port}/moved`, options());
    expect(response).toMatchObject({ status: 302, body: '' });
    expect(response.headers.location).toBe('/page');
  });

  it('refuses a body in an encoding it did not ask for, rather than store it as text', async () => {
    const transport = createHttpsTransport({ ca });
    await expect(transport(`https://${HOST}:${port}/gzipped`, options())).rejects.toMatchObject({
      kind: 'not_text',
    });
    expect(await transport(`https://${HOST}:${port}/identity`, options())).toMatchObject({
      status: 200,
      body: '<p>plain</p>',
    });
  });

  it('refuses a body that declares itself too large', async () => {
    const transport = createHttpsTransport({ ca });
    await expect(
      transport(`https://${HOST}:${port}/declared-large`, options({ maxBytes: 1000 })),
    ).rejects.toMatchObject({ kind: 'too_large' });
  });

  it('stops reading a body that grows past the limit', async () => {
    const transport = createHttpsTransport({ ca });
    await expect(
      transport(`https://${HOST}:${port}/endless`, options({ maxBytes: 200_000 })),
    ).rejects.toMatchObject({ kind: 'too_large' });
    await expect.poll(() => streamClosedEarly, { timeout: 3000 }).toBe(true);
  });

  it('gives up when the deadline passes', async () => {
    const transport = createHttpsTransport({ ca });
    const started = Date.now();
    await expect(
      transport(`https://${HOST}:${port}/silent`, options({ timeoutMs: 200 })),
    ).rejects.toMatchObject({ kind: 'timeout' });
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('stops when the caller aborts', async () => {
    const transport = createHttpsTransport({ ca });
    const controller = new AbortController();
    const pending = transport(
      `https://${HOST}:${port}/silent`,
      options({ signal: controller.signal }),
    );
    setTimeout(() => controller.abort(), 50);
    await expect(pending).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('reports a closed port as unreachable', async () => {
    const closed = https.createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const closedPort = (closed.address() as AddressInfo).port;
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    await expect(
      httpsTransport(`https://${HOST}:${closedPort}/page`, options()),
    ).rejects.toMatchObject({ kind: 'unreachable' });
  });

  it('is never reached by the public adapter for a loopback address', async () => {
    let used = false;
    const transport = createHttpsTransport({ ca });
    const research = new LiveWebResearch({
      resolver: async () => [{ address: '127.0.0.1', family: 4 }],
      transport: (url, transportOptions) => {
        used = true;
        return transport(url, transportOptions);
      },
    });
    await expect(
      research.fetchPage({ url: `https://${HOST}/page`, allowedDomain: 'example.test' }),
    ).rejects.toMatchObject({ kind: 'not_allowed' });
    expect(used).toBe(false);
  });
});
