import { createServer } from 'node:http';

/**
 * Stands in for the notice relay during the production-mode browser test. The app,
 * running as a production build, posts sign-in notices here (NOTIFY_ADAPTER=webhook);
 * the test asks for the latest one sent to an address. Nothing leaves this machine.
 */
const PORT = Number(process.env.SINK_PORT ?? 3191);
const SECRET = process.env.NOTIFY_WEBHOOK_SECRET ?? '';
const notices: { to: string; subject: string; body: string }[] = [];

const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', `http://127.0.0.1:${PORT}`);
  const answer = (status: number, body: unknown) => {
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  if (url.pathname === '/health') return answer(200, { ok: true });
  if (!SECRET || request.headers.authorization !== `Bearer ${SECRET}`) return answer(401, {});

  if (request.method === 'POST' && url.pathname === '/notices') {
    let raw = '';
    request.on('data', (chunk: Buffer) => (raw += chunk.toString('utf8')));
    request.on('end', () => {
      try {
        const notice = JSON.parse(raw) as { to: string; subject: string; body: string };
        notices.push({ to: notice.to, subject: notice.subject, body: notice.body });
        answer(202, {});
      } catch {
        answer(400, {});
      }
    });
    return;
  }
  if (request.method === 'GET' && url.pathname === '/notices') {
    const to = url.searchParams.get('to');
    return answer(200, { notice: notices.findLast((notice) => notice.to === to) ?? null });
  }
  return answer(404, {});
});

server.listen(PORT, '127.0.0.1');
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => server.close());
