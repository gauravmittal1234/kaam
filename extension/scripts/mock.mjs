// Runs the test stand-in for the Rolish server by hand, for MANUAL_TEST.md.
// It is NOT the real server: everything is kept in memory, except the received audio, which is
// written to manual-audio/ so a person can listen to it. Delete that folder afterwards.
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const bundled = new URL('node_modules/.cache/rolish-mock-server.mjs', root);
await build({
  absWorkingDir: root.pathname,
  entryPoints: ['test/mock-server.ts'],
  outfile: bundled.pathname,
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'warning',
});
const { startMockServer } = await import(bundled.href);

const audio = new URL('manual-audio/', root);
mkdirSync(audio, { recursive: true });
const CODE = 'K7M2QX9P';

const server = await startMockServer({
  port: Number(process.env.PORT ?? 3987),
  reusableCodes: true,
  pairingCodes: { [CODE]: 'Asha' },
  // Fictional companies.
  interviews: [
    { id: 'int_101', companyName: 'Tamarind Labs', roleTitle: 'Product Manager' },
    { id: 'int_102', companyName: 'Northwind Looms', roleTitle: 'Growth Lead' },
  ],
  forbiddingInterviewIds: ['int_102'],
  onReply: ({ method, path, status }) =>
    console.log(`${new Date().toISOString().slice(11, 19)}  ${status}  ${method} ${path}`),
  onChunk: (sessionId, chunk) => {
    const name = `${sessionId}-${chunk.track}-${String(chunk.seq).padStart(3, '0')}.webm`;
    writeFileSync(new URL(name, audio), chunk.bytes);
  },
});

console.log(`Mock Rolish server (tests only) at ${server.origin}`);
console.log(`Pairing code: ${CODE}`);
console.log(`Build the extension with: ROLISH_ORIGIN=${server.origin} npm run build`);
console.log('Received audio is written to manual-audio/. Press Ctrl+C to stop.');
