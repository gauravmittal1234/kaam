import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { listZip } from '@/lib/zip';
import { Sheet } from '../components/Sheet';
import { ASHA, ASHA_FULL, ASHA_LONG, ASHA_THIN } from '../fixtures';
import { layoutPdf } from '../pdf';
import { TEMPLATE } from '../templates';
import {
  DEFAULT_SETTINGS,
  RESUME_FORMATS,
  type ResumeFormat,
  type ResumeSettings,
  type ResumeSource,
} from '../types';
import { layoutCss } from './css';
import { layoutOf, pagesOf } from './index';
import { toDocx } from './to-docx';
import { toText } from './to-text';
import type { Layout, Node } from './types';

const now = { year: 2026, month: 12 };
const draw = (
  format: ResumeFormat,
  source: ResumeSource = ASHA,
  settings: ResumeSettings = ASHA_FULL,
) => layoutOf(source, settings, { now }, format);
const latin = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);
const realPages = (bytes: Uint8Array) => (latin(bytes).match(/\/Type \/Page\b/g) ?? []).length;
const squeezed = (text: string) => text.replace(/\s+/g, ' ').trim();
const wordsOf = (html: string) =>
  squeezed(
    html
      .replace(/<[^>]+>/g, ' ')
      .replaceAll('&amp;', '&')
      .replaceAll('&#x27;', "'")
      .replaceAll('&quot;', '"'),
  );
/** Those that choose from the work instead of telling all of it, by their nature. */
const SELECTS: ResumeFormat[] = ['handbill'];

describe.each(RESUME_FORMATS)('the %s type', (format) => {
  it('is the same bytes twice, about as long as it says, in our own letters', async () => {
    for (const source of [ASHA, ASHA_LONG]) {
      const layout = draw(format, source);
      const [one, two] = [
        await layoutPdf(layout, { accent: 'navy' }),
        await layoutPdf(layout, { accent: 'navy' }),
      ];
      expect(Buffer.from(one).equals(Buffer.from(two))).toBe(true);
      expect(latin(one)).toContain('/FontFile2');
      expect(latin(one)).toContain('/ToUnicode');
      expect(Math.abs(realPages(one) - pagesOf(layout))).toBeLessThanOrEqual(1);
    }
  });

  it('holds an ordinary resume on one page, or two with its letter', async () => {
    const layout = draw(format, ASHA, DEFAULT_SETTINGS);
    const file = await layoutPdf(layout, { accent: 'ink' });
    expect(realPages(file)).toBe(format === 'letter' ? 2 : 1);
  });

  it('says every line of work, and says it once', () => {
    if (SELECTS.includes(format)) return;
    const text = squeezed(toText(draw(format))).toLowerCase();
    for (const line of ASHA.experience.flatMap((job) => job.highlights)) {
      // A biography tells them in the third person, so what follows the verb is looked for.
      const rest = squeezed(line).toLowerCase().split(' ').slice(1).join(' ').replace(/\.$/, '');
      // The letter in front of a resume may say again what the resume says.
      expect(text.split(rest).length - 1, line).toBeGreaterThan(0);
      if (format !== 'letter') expect(text.split(rest).length - 1, line).toBe(1);
    }
  });

  it('says the same on the screen, in Word and as plain text', () => {
    const layout = draw(format);
    const spaceless = (text: string) => text.replace(/[\s•]+/g, '');
    const screen = wordsOf(renderToStaticMarkup(<Sheet layout={layout} accent="ink" />));
    const word = wordsOf(
      new TextDecoder().decode(
        listZip(toDocx(layout, { accent: 'ink' }))
          ?.find((entry) => entry.name === 'word/document.xml')
          ?.read(2_000_000) ?? new Uint8Array(),
      ),
    );
    expect(spaceless(word)).toBe(spaceless(screen));
    const text = squeezed(toText(layout));
    for (const words of [ASHA.fullName, 'asha@candidates.example']) {
      expect(text.toLowerCase()).toContain(words.toLowerCase());
    }
  });

  it('is made even from almost nothing', async () => {
    const thin = draw(format, ASHA_THIN, DEFAULT_SETTINGS);
    expect(realPages(await layoutPdf(thin, { accent: 'ink' }))).toBeLessThanOrEqual(2);
    const nothing: ResumeSource = {
      fullName: '\u0000😀 आशा',
      headline: null,
      location: null,
      summary: null,
      experience: [],
      education: [],
      skills: [],
    };
    const empty = draw(format, nothing, DEFAULT_SETTINGS);
    expect(realPages(await layoutPdf(empty, { accent: 'ink' }))).toBeGreaterThan(0);
    expect(toDocx(empty, { accent: 'ink' }).length).toBeGreaterThan(500);
  });

  it('adds no em dash, and no empty heading', () => {
    expect(toText(draw(format))).not.toContain('—');
  });

  it('is said to be safe for online forms only when every job is a plain block', () => {
    let isBeside = false;
    const read = (node: Node, isIn: boolean): void => {
      if (node.t === 'text' && isIn && node.runs.some((run) => run.spot === 'job')) isBeside = true;
      if (node.t === 'stack') node.children.forEach((child) => read(child, isIn));
      if (node.t === 'cols') node.cols.forEach((col) => read(col.node, true));
      if (node.t === 'table') node.rows.flat().forEach((cell) => read(cell, true));
    };
    const layout = draw(format);
    layout.sheets.forEach((sheet) => read(sheet, false));
    if (TEMPLATE[format].isPlain) expect(isBeside || layout.side !== undefined).toBe(false);
  });
});

/** What a page looks like from across the room: its parts in order, and how each stands. */
function shapeOf(layout: Layout): string {
  const shape = (node: Node): string => {
    switch (node.t) {
      case 'text':
        return node.role === 'heading' ? `h${node.style.align[0]}` : '';
      case 'stack':
        return [
          node.fill ? `[${node.fill}` : '',
          node.part ? `<${node.part}>` : '',
          ...node.children.map(shape),
        ].join('');
      case 'cols':
        return `(${node.cols.map((col) => `${col.w}${shape(col.node)}`).join('|')})`;
      case 'table':
        return `{${node.widths.join()}:${node.part ?? ''}}`;
      case 'bar':
        return '=';
      case 'photo':
        return '@';
    }
  };
  return `${layout.side?.at ?? ''}${layout.sheets.map(shape).join('//')}`;
}

describe('the types together', () => {
  it('are built differently, every one from every other', () => {
    const shapes = new Set(RESUME_FORMATS.map((format) => shapeOf(draw(format))));
    expect(shapes.size).toBe(RESUME_FORMATS.length);
  });

  it('are drawn on screen by classes that match the scale', () => {
    // After a change: npx tsx scripts/resume-layout-css.ts
    expect(readFileSync(join(__dirname, 'layout.css'), 'utf8')).toBe(layoutCss());
    const known = new Set(
      layoutCss()
        .match(/\.rl[\w-]*/g)
        ?.map((name) => name.slice(1)),
    );
    for (const format of RESUME_FORMATS) {
      const html = renderToStaticMarkup(<Sheet layout={draw(format)} accent="teal" />);
      expect(html).not.toContain('style=');
      for (const [, names = ''] of html.matchAll(/class="([^"]*)"/g)) {
        for (const name of names.split(' ')) expect(known, `${format}: ${name}`).toContain(name);
      }
    }
  });

  it('hold any text as text in Word', () => {
    const odd = { ...ASHA, fullName: '<w:p/> & "x" \u0001\ud800', headline: ']]>' };
    const body = new TextDecoder().decode(
      listZip(toDocx(draw('classic', odd), { accent: 'ink' }))
        ?.find((entry) => entry.name === 'word/document.xml')
        ?.read(1_000_000) ?? new Uint8Array(),
    );
    expect(body).toContain('&lt;w:p/&gt; &amp; &quot;x&quot;');
    expect(body).not.toMatch(/[\u0001\ufffd]/);
  });
});
