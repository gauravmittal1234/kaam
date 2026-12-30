// Builds the side panel, unpacked, into dist-panel/ (or dist-panel-e2e/ with --e2e).
//   ROLISH_ORIGIN=https://your-rolish-address node build-panel.mjs
// ROLISH_PANEL_LINKEDIN=no builds one that reads nothing on LinkedIn.
// ROLISH_PANEL_SITES=naukri builds one that applies on these sites alone.
// --live: for app.rolish.in, with the sites that are ready, into dist-panel-live/.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { checkOrigin, renderManifest } from './scripts/manifest.mjs';

const root = new URL('./', import.meta.url);
const isTest = process.argv.includes('--e2e');
// The test with the real server has its own folder, so that both can run at the same time.
const isLive = process.argv.includes('--live');
/** The sites on which applying is ready to be tried by a person. */
const READY = 'naukri';
const folder = !isTest
  ? isLive
    ? 'dist-panel-live'
    : 'dist-panel'
  : process.argv.includes('--together')
    ? 'dist-panel-together'
    : 'dist-panel-e2e';
const outdir = new URL(`${folder}/`, root);
const origin = checkOrigin(
  isLive ? 'https://app.rolish.in' : (process.env.ROLISH_ORIGIN ?? 'http://localhost:3100'),
);
const sites = isLive ? READY : process.env.ROLISH_PANEL_SITES;
const linkedin = process.env.ROLISH_PANEL_LINKEDIN || 'yes';
if (!['yes', 'no'].includes(linkedin)) {
  throw new Error(`ROLISH_PANEL_LINKEDIN must be yes or no, not "${linkedin}"`);
}
const switches = {
  __READS_LINKEDIN__: String(linkedin === 'yes'),
  __APPLY_SITES__: sites ? JSON.stringify(sites) : 'undefined',
};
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
  define: {
    __ROLISH_ORIGIN__: JSON.stringify(origin),
    __CHUNK_SECONDS__: 'undefined',
    __CONFIRM_SECONDS__: isTest ? '6' : 'undefined',
    ...switches,
  },
  logLevel: 'warning',
});
// Runs in the page on a click. Its last value is the reading, which Chrome hands back.
await build({
  absWorkingDir: root.pathname,
  entryPoints: { page: 'panel/page.ts' },
  outdir: outdir.pathname,
  bundle: true,
  format: 'iife',
  globalName: 'rolishPage',
  define: switches,
  footer: { js: 'rolishPage.read();' },
  target: 'chrome116',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
});
// Runs in the tab of an approved application, on a site the person switched on.
await build({
  absWorkingDir: root.pathname,
  entryPoints: { 'apply-page': 'panel/apply/page.ts' },
  outdir: outdir.pathname,
  bundle: true,
  format: 'iife',
  define: switches,
  target: 'chrome116',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
});
for (const file of ['panel.html', 'panel.css']) {
  cpSync(new URL(`panel/${file}`, root), new URL(file, outdir));
}
cpSync(new URL('panel/fonts/', root), new URL('fonts/', outdir), { recursive: true });
cpSync(new URL('static/icons/', root), new URL('icons/', outdir), { recursive: true });
const template = readFileSync(new URL('panel/manifest.template.json', root), 'utf8');
const manifest = renderManifest(template, origin, version);
if (linkedin === 'no') {
  manifest.optional_host_permissions = manifest.optional_host_permissions.filter(
    (site) => !site.includes('linkedin'),
  );
}
// A test cannot press Chrome's own icon, which is what allows a page to be read. Its build may
// read the sites it answers for itself instead. The build people get never has these.
if (isTest) {
  const hosts = [
    ...['linkedin.com', 'indeed.com', 'naukri.com', 'greenhouse.io', 'lever.co', 'ashbyhq.com'],
    ...['foundit.in', 'shine.com', 'timesjobs.com', 'instahyre.com', 'hirist.tech', 'hirist.com'],
    ...['iimjobs.com', 'cutshort.io', 'apna.co', 'internshala.com', 'wellfound.com'],
    ...['workindia.in', 'glassdoor.co.in', 'glassdoor.com'],
  ];
  manifest.host_permissions.push(...hosts.map((site) => `https://*.${site}/*`));
}
writeFileSync(new URL('manifest.json', outdir), JSON.stringify(manifest, null, 2) + '\n');
console.log(
  `Built ${folder} for ${origin} (version ${version}${linkedin === 'no' ? ', without LinkedIn' : ''})`,
);
