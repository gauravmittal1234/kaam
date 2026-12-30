import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { getConfig } from '@/lib/config';
import { html, Html, jsonLd } from './html';

/**
 * What stands around a page: the header and the footer of the website, taken from the built
 * website itself, so that they are always the same as on every other page of it.
 * `site/build.py` writes `open-jobs/shell.html` with these marks in it.
 */
const MARKS = { title: '%TITLE%', desc: '%DESC%', head: '<!--HEAD-->', body: '<!--BODY-->' };

const PLAIN = `<!DOCTYPE html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${MARKS.title}</title>
<meta name="description" content="${MARKS.desc}">
<link rel="icon" href="/img/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/site.css">${MARKS.head}
</head>
<body>
<header class="nav"><div class="wrap nav-in"><a class="brand" href="/"><img src="/img/logo.svg" alt="Rolish home" width="120" height="26"></a></div></header>
<main id="main" tabindex="-1">${MARKS.body}</main>
</body>
</html>`;

let kept: { words: string; file: string; at: number } | null = null;
function shell(): string {
  const file = path.join(getConfig().siteDir, 'open-jobs/shell.html');
  try {
    // The website is built anew with each delivery, while this process may still run.
    const at = statSync(file).mtimeMs;
    if (kept?.file !== file || kept.at !== at)
      kept = { words: readFileSync(file, 'utf8'), file, at };
    return kept.words;
  } catch {
    return PLAIN;
  }
}

export interface PageOf {
  title: string;
  description: string;
  /** Its own address, from the first slash. */
  path: string;
  /** Null: search engines may not list it. */
  isListed: boolean;
  /** Address of its picture for sharing. */
  picture?: string;
  structured?: unknown[];
  body: Html;
}

const FOLDER = path.join(process.cwd(), 'src/modules/job-pages');
const files = new Map<string, { words: string; name: string }>();
/** Our own style and script, under a name that changes with what is in them. */
export function ownFile(kind: 'css' | 'js'): { words: string; name: string } {
  const known = files.get(kind);
  if (known && process.env.NODE_ENV === 'production') return known;
  const words = readFileSync(path.join(FOLDER, `browser.${kind}`), 'utf8');
  const hash = createHash('sha256').update(words).digest('hex').slice(0, 10);
  const file = { words, name: `pages.${hash}.${kind}` };
  files.set(kind, file);
  return file;
}

/** The website's address, or nothing on a developer's machine: links then stay relative. */
export const siteUrl = (): string => getConfig().waitlist.siteOrigin ?? '';

export function wholePage(page: PageOf): string {
  const site = siteUrl();
  const address = `${site}${page.path}`;
  const picture = `${site}${page.picture ?? '/img/og.png'}`;
  const head = html`${
      page.isListed
        ? site && html`<link rel="canonical" href="${address}" />`
        : html`<meta name="robots" content="noindex" />`
    }
    <meta property="og:url" content="${address}" />
    <meta property="og:title" content="${page.title}" />
    <meta property="og:description" content="${page.description}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Rolish" />
    <meta property="og:image" content="${picture}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="stylesheet" href="/open-jobs/files/${ownFile('css').name}" />
    <script src="/open-jobs/files/${ownFile('js').name}" defer></script>
    ${
      page.isListed && page.structured?.length
        ? jsonLd({ '@context': 'https://schema.org', '@graph': page.structured })
        : ''
    }`;
  const put: [string, string][] = [
    [MARKS.title, html`${page.title}`.text],
    [MARKS.desc, html`${page.description}`.text],
    [MARKS.head, head.text],
    [MARKS.body, page.body.text],
  ];
  // As functions, so that "$&" in a job's title is only text.
  return put.reduce((all, [mark, words]) => all.replace(mark, () => words), shell());
}

export function crumbs(trail: [string, string][]): Html {
  const above: [string, string][] = [['/', 'Home'], ...trail.slice(0, -1)];
  return html`<nav class="crumbs" aria-label="Breadcrumb">
    <ol>
      ${above.map(([to, name]) => html`<li><a href="${to}">${name}</a></li>`)}
      <li aria-current="page">${trail.at(-1)![1]}</li>
    </ol>
  </nav>`;
}

export const crumbData = (trail: [string, string][]): unknown => ({
  '@type': 'BreadcrumbList',
  itemListElement: ([['/', 'Home'], ...trail] as [string, string][]).map(([to, name], index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name,
    ...(index < trail.length ? { item: `${siteUrl()}${to}` } : {}),
  })),
});
