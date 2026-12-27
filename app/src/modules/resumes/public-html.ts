import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createElement as h, type ReactElement } from 'react';
import type * as ReactDomServer from 'react-dom/server';
import { getConfig } from '@/lib/config';
import { WebResume } from './components/WebResume';
import type { PublicResume } from './web-page';

/**
 * The public page as one plain document: no script and nothing else to fetch. It is made here and
 * not as a page of the app because it must set its own "keep out" header for search engines from
 * what its owner chose, and because a visitor should not have to download the app to read it.
 */

// The app's bundler gives code on the server a React that cannot write HTML; this is the package.
const load = createRequire(path.join(process.cwd(), 'package.json'));
const render = (element: ReactElement) =>
  `<!DOCTYPE html>${(load('react-dom/server') as typeof ReactDomServer).renderToStaticMarkup(element)}`;

let css: string | null = null;
function styles(): string {
  if (css !== null && process.env.NODE_ENV === 'production') return css;
  const file = path.join(process.cwd(), 'src/modules/resumes/components/web-resume.css');
  css = readFileSync(file, 'utf8').replace(/\/\*[^]*?\*\//g, '');
  return css;
}

function page(
  head: { title: string; description?: string | null; canonical?: string },
  nonce: string | null,
  ...body: ReactElement[]
): string {
  return render(
    h(
      'html',
      { lang: 'en-IN' },
      h(
        'head',
        null,
        h('meta', { charSet: 'utf-8' }),
        h('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }),
        h('title', null, head.title),
        head.description ? h('meta', { name: 'description', content: head.description }) : null,
        head.canonical ? h('link', { rel: 'canonical', href: head.canonical }) : null,
        head.canonical ? h('meta', { property: 'og:title', content: head.title }) : null,
        h('style', { nonce: nonce ?? undefined, dangerouslySetInnerHTML: { __html: styles() } }),
      ),
      h('body', { className: 'wr-page' }, ...body),
    ),
  );
}

export function publicResumeHtml(
  resume: PublicResume,
  { url, nonce }: { url: string; nonce: string | null },
): string {
  const { appName, appUrl, grievanceOfficer } = getConfig();
  const { document, accent } = resume;
  const report = grievanceOfficer
    ? `mailto:${grievanceOfficer.email}?subject=${encodeURIComponent('Report a web resume')}&body=${encodeURIComponent(`${url}\n\nWhat is wrong with it:\n`)}`
    : null;
  return page(
    {
      title: [document.name, document.headline].filter(Boolean).join(', '),
      description: document.headline,
      canonical: url,
    },
    nonce,
    h(
      'main',
      { key: 'main' },
      h(WebResume, {
        document,
        accent,
        download: h('a', { className: 'wr-button', href: `${url}/resume.pdf` }, 'Download PDF'),
      }),
    ),
    h(
      'footer',
      { key: 'foot', className: 'wr-foot' },
      h('a', { href: appUrl }, `Made with ${appName}`),
      report ? h('a', { href: report }, 'Report this page') : null,
    ),
  );
}

/** One answer for an address nobody has, a page taken down and an account that is gone. */
export const noPageHtml = (nonce: string | null): string =>
  page(
    { title: 'No page here' },
    nonce,
    h(
      'main',
      { key: 'main', className: 'wr-none' },
      h('h1', null, 'There is no page here'),
      h('p', null, 'Check the address, or ask the person who sent it to you.'),
    ),
  );
