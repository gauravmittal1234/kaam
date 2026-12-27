// Builds the LinkedIn side panel, unpacked, into dist-panel/ (or dist-panel-e2e/ with --e2e).
//   ROLISH_ORIGIN=https://your-rolish-address node build-panel.mjs
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { checkOrigin, renderManifest } from './scripts/manifest.mjs';

const root = new URL('./', import.meta.url);
const folder = process.argv.includes('--e2e') ? 'dist-panel-e2e' : 'dist-panel';
const outdir = new URL(`${folder}/`, root);
const origin = checkOrigin(process.env.ROLISH_ORIGIN ?? 'http://localhost:3100');
const { version } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));

rmSync(outdir, { recursive: true, force: true });
mkdirSync(outdir, { recursive: true });
await build({
  absWorkingDir: root.pathname,
  entryPoints: { 'service-worker': 'panel/service-worker.ts', panel: 'panel/panel.ts' },
  outdir: outdir.pathname,
  bundle: true,
  format: 'iife',
  target: 'chrome116',
  minify: true,
  legalComments: 'none',
  define: { __ROLISH_ORIGIN__: JSON.stringify(origin), __CHUNK_SECONDS__: 'undefined' },
  logLevel: 'warning',
});
for (const file of ['panel/panel.html', 'panel/panel.css', 'static/popup.css']) {
  cpSync(new URL(file, root), new URL(file.split('/').at(-1), outdir));
}
cpSync(new URL('static/icons/', root), new URL('icons/', outdir), { recursive: true });
const template = readFileSync(new URL('panel/manifest.template.json', root), 'utf8');
writeFileSync(
  new URL('manifest.json', outdir),
  JSON.stringify(renderManifest(template, origin, version), null, 2) + '\n',
);
console.log(`Built ${folder} for ${origin} (version ${version})`);
