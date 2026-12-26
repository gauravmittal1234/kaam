// Builds the unpacked extension into dist/ (or dist-e2e/ with --e2e, which cuts audio every two
// seconds instead of thirty unless --full-chunks is given too).
//   ROLISH_ORIGIN=https://your-rolish-address node build.mjs
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { checkOrigin, renderManifest } from './scripts/manifest.mjs';

const e2e = process.argv.includes('--e2e');
const shortChunks = e2e && !process.argv.includes('--full-chunks');
const root = new URL('./', import.meta.url);
const outdir = new URL(e2e ? 'dist-e2e/' : 'dist/', root);
const origin = checkOrigin(
  process.env.ROLISH_ORIGIN ?? (e2e ? 'http://127.0.0.1:3987' : 'http://localhost:3100'),
);
const { version } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));

rmSync(outdir, { recursive: true, force: true });
mkdirSync(outdir, { recursive: true });

await build({
  absWorkingDir: new URL('.', root).pathname,
  entryPoints: {
    'service-worker': 'src/service-worker.ts',
    offscreen: 'src/offscreen.ts',
    popup: 'src/popup.ts',
    permission: 'src/permission.ts',
    banner: 'src/banner.ts',
  },
  outdir: outdir.pathname,
  bundle: true,
  format: 'iife',
  target: 'chrome116',
  minify: true,
  legalComments: 'none',
  define: {
    __ROLISH_ORIGIN__: JSON.stringify(origin),
    __CHUNK_SECONDS__: shortChunks ? '2' : 'undefined',
  },
  logLevel: 'warning',
});

for (const file of ['popup.html', 'offscreen.html', 'permission.html', 'popup.css']) {
  cpSync(new URL(`static/${file}`, root), new URL(file, outdir));
}
cpSync(new URL('static/icons/', root), new URL('icons/', outdir), { recursive: true });

const template = readFileSync(new URL('static/manifest.template.json', root), 'utf8');
writeFileSync(
  new URL('manifest.json', outdir),
  JSON.stringify(renderManifest(template, origin, version), null, 2) + '\n',
);

console.log(`Built ${e2e ? 'dist-e2e' : 'dist'} for ${origin} (version ${version})`);
