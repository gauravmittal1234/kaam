import { execFileSync } from 'node:child_process';
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { getConfig } from '@/lib/config';

/**
 * `npm run site`: build the public website for this machine and serve it at SITE_URL
 * (http://localhost:3105), so that its forms work with `npm run dev`. The site is built with
 * the app's own address, legal name and contact, so its notice is the one the app expects.
 * Without a legal name and a contact it is the private-testing site, which has no form.
 */

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

const { appUrl, storageDir, waitlist } = getConfig();
const site = new URL(waitlist.siteOrigin ?? 'http://localhost:3105');
if (site.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(site.hostname)) {
  process.stderr.write(
    'SITE_URL is not an address on this machine. This only serves the site locally.\n',
  );
  process.exit(1);
}
const port = Number(site.port || 80);
const root = path.join(storageDir, `site-${port}`);

const hasForm = Boolean(waitlist.legalName && waitlist.contactEmail);
execFileSync('python3', [path.resolve(process.cwd(), '../site/build.py')], {
  env: {
    ...process.env,
    ROLISH_APP_URL: appUrl,
    COMPANY_LEGAL_NAME: waitlist.legalName ?? '',
    PRIVACY_CONTACT_EMAIL: waitlist.contactEmail ?? '',
    ROLISH_SITE_OUT: root,
    ROLISH_SIGNUPS: hasForm ? 'open' : '',
  },
  stdio: 'inherit',
});

/** A file inside the built folder, or null: never one outside it. */
function fileFor(address: string): string | null {
  try {
    const { pathname } = new URL(address, site);
    const file = path.join(
      root,
      decodeURIComponent(pathname.endsWith('/') ? `${pathname}index.html` : pathname),
    );
    return file.startsWith(root + path.sep) && statSync(file).isFile() ? file : null;
  } catch {
    return null;
  }
}

createServer((request, response) => {
  const file = fileFor(request.url ?? '/');
  if (!file) {
    response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
    return;
  }
  const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
  response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  createReadStream(file).pipe(response);
}).listen(port, site.hostname, () => {
  process.stdout.write(
    `The website is at ${site.origin}. ${hasForm ? `Its forms post to ${appUrl}.` : 'It has no form: set COMPANY_LEGAL_NAME and PRIVACY_CONTACT_EMAIL to get one.'}\n`,
  );
});
