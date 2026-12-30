import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createElement as h, Fragment, type ReactElement } from 'react';
import type * as ReactDomServer from 'react-dom/server';
import { getConfig } from '@/lib/config';
import type { ResumeDocument } from './types';
import type { PublicResume } from './web-page';
import type { WebDesign, WebLook } from './web-resume/designs';
import type { WebArt } from './web-resume/read';
import { WebResume } from './web-resume/WebResume';

/**
 * The public page as one plain document: nothing else to fetch but the letters of its own design,
 * and one small script of ours that makes it move. The page is whole without that script. It is made here and not as a page of the app because it must set its own "keep
 * out" header for search engines from what its owner chose, and because a visitor should not have
 * to download the app to read it.
 */

// The app's bundler gives code on the server a React that cannot write HTML; this is the package.
const load = createRequire(path.join(process.cwd(), 'package.json'));
const render = (element: ReactElement) =>
  `<!DOCTYPE html>${(load('react-dom/server') as typeof ReactDomServer).renderToStaticMarkup(element)}`;

const kept = new Map<WebDesign, string>();
/** What every design stands on, and the one design. A page never carries the others. */
function styles(design: WebDesign): string {
  const known = kept.get(design);
  if (known !== undefined && process.env.NODE_ENV === 'production') return known;
  const read = (name: string) =>
    readFileSync(path.join(process.cwd(), 'src/modules/resumes/web-resume', `${name}.css`), 'utf8');
  // The design before the base: the rules for paper stand in the base and come last.
  const css = `${read(design)}${read('base')}`
    .replace(/\/\*[^]*?\*\//g, '')
    .replace(/\s*\n\s*/g, '\n');
  kept.set(design, css);
  return css;
}

let moves: string | null = null;
/** The file the editor's preview imports, as a plain script that runs on the page it stands in. */
function script(): string {
  if (moves !== null && process.env.NODE_ENV === 'production') return moves;
  const file = path.join(process.cwd(), 'src/modules/resumes/web-resume/enhance.js');
  const code = readFileSync(file, 'utf8')
    .replace(/^\s*(?:\/\*\*?[^]*?\*\/|\/\/.*)\n/gm, '')
    .replace('export function enhance', 'function enhance')
    .replace(/^ +/gm, '');
  moves = `(() => {\n${code}\nenhance(document.querySelector('.wr'));\n})();`;
  return moves;
}

interface PageInput {
  document: ResumeDocument;
  look: WebLook;
  /** Its address on the web. Null for a preview, which has none. */
  url: string | null;
  downloadHref: string;
  nonce: string | null;
  foot: ReactElement;
  art: WebArt;
}

function resumeHtml({ document, look, url, downloadHref, nonce, foot, art }: PageInput): string {
  const title = [document.name, document.headline].filter(Boolean).join(', ');
  return render(
    h(
      'html',
      { lang: 'en-IN' },
      h(
        'head',
        null,
        h('meta', { charSet: 'utf-8' }),
        h('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }),
        h('title', null, title),
        document.headline ? h('meta', { name: 'description', content: document.headline }) : null,
        url ? h('link', { rel: 'canonical', href: url }) : null,
        url ? h('meta', { property: 'og:title', content: title }) : null,
        url && art.photo
          ? h('meta', { property: 'og:image', content: new URL(art.photo, url).href })
          : null,
        h('style', {
          nonce: nonce ?? undefined,
          dangerouslySetInnerHTML: { __html: styles(look.design) },
        }),
      ),
      h(
        'body',
        { className: 'wr-page' },
        h('main', null, h(WebResume, { document, look, downloadHref, isPage: true, foot, art })),
        h('script', {
          nonce: nonce ?? undefined,
          dangerouslySetInnerHTML: { __html: script() },
        }),
      ),
    ),
  );
}

export function publicResumeHtml(
  { document, look, art }: PublicResume,
  { url, nonce }: { url: string; nonce: string | null },
): string {
  const { appName, appUrl, grievanceOfficer } = getConfig();
  const report = grievanceOfficer
    ? `mailto:${grievanceOfficer.email}?subject=${encodeURIComponent('Report a web resume')}&body=${encodeURIComponent(`${url}\n\nWhat is wrong with it:\n`)}`
    : null;
  return resumeHtml({
    document,
    look,
    art,
    url,
    nonce,
    downloadHref: `${url}/resume.pdf`,
    foot: h(
      Fragment,
      null,
      h('a', { href: appUrl }, `Made with ${appName}`),
      report ? h('a', { href: report }, 'Report this page') : null,
    ),
  });
}

/** The same page for its owner alone, before it is published. */
export function previewResumeHtml(
  document: ResumeDocument,
  look: WebLook,
  { nonce, art = {} }: { nonce: string | null; art?: WebArt },
): string {
  return resumeHtml({
    document,
    look,
    art,
    url: null,
    nonce,
    downloadHref: '/api/resume/pdf',
    foot: h('span', null, `Made with ${getConfig().appName}`),
  });
}
