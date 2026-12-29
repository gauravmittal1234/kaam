import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { listZip } from '@/lib/zip';
import { educationKey } from './build';
import { ASHA_FULL, ASHA_LONG, ASHA } from './fixtures';
import { layoutOf } from './layout';
import { toDocx } from './layout/to-docx';
import { layoutPdf } from './pdf';
import { TEMPLATE } from './templates';
import { DEFAULT_SETTINGS, RESUME_FORMATS, type ResumeFormat } from './types';

const NOW = { year: 2026, month: 12 };

/** What an application system keeps of a resume: the words alone, in the order of the file. */
const settingsFor = (format: ResumeFormat) => ({
  ...DEFAULT_SETTINGS,
  format,
  contact: {
    email: 'asha@example.test',
    phone: '+91 98765 43210',
    city: null,
    links: ['linkedin.com/in/asha'],
  },
  extras: {
    projects: [
      {
        title: 'Refund tracker',
        link: 'github.com/asha/refunds',
        dates: '2025',
        points: ['Shows a refund in 4 steps.'],
      },
    ],
    achievements: ['2nd of 140 teams, Smart India Hackathon 2019'],
    certificates: ['SQL Advanced, HackerRank, 2023'],
    languages: ['English, fluent', 'Hindi, native'],
    marks: ASHA.education.map((entry) => ({ key: educationKey(entry), text: '8.4 CGPA' })),
  },
});
const NEEDED = [
  ...['asha@example.test', '98765 43210', 'linkedin.com/in/asha', '8.4 CGPA', 'Refund tracker'],
  ...['github.com/asha/refunds', 'Smart India Hackathon', 'SQL Advanced', 'Hindi, native'],
  ...ASHA.experience.flatMap((job) => [job.title, job.company]),
];
/** What these leave out or say in a table of their own, by their nature. */
const LEAVES_OUT: Partial<Record<ResumeFormat, string[]>> = {
  european: ['Hindi, native'],
  biography: ['8.4 CGPA', 'github.com/asha/refunds'],
};
const squeezed = (text: string) => text.replace(/\s+/g, ' ').toLowerCase();

function expectWhole(format: ResumeFormat, text: string) {
  const words = squeezed(text);
  // A flyer picks a few things out.
  if (format === 'handbill') return;
  for (const needed of NEEDED) {
    if (LEAVES_OUT[format]?.includes(needed)) continue;
    expect(words).toContain(squeezed(needed));
  }
  // Where a form can read it safely the name comes first, and the jobs keep their order.
  if (!TEMPLATE[format].isPlain) return;
  expect(words.trim().startsWith('asha')).toBe(true);
  const places = ASHA.experience.map((job) => words.indexOf(squeezed(job.company)));
  expect(places).toEqual([...places].sort((a, b) => a - b));
}

const hasReader = spawnSync('pdftotext', ['-v'], { timeout: 10_000 }).error === undefined;

describe('a machine reads the file back', () => {
  it.each(RESUME_FORMATS)('Word, in %s', (format) => {
    const settings = settingsFor(format);
    const body = listZip(toDocx(layoutOf(ASHA, settings, { now: NOW }), settings))
      ?.find((entry) => entry.name === 'word/document.xml')
      ?.read(1_000_000);
    expectWhole(
      format,
      new TextDecoder()
        .decode(body ?? new Uint8Array())
        .replaceAll('</w:p>', ' ')
        .replace(/<[^>]+>/g, '')
        .replaceAll('&amp;', '&'),
    );
  });

  // Needs poppler (`brew install poppler`), which the checks on GitHub do not have.
  it.skipIf(!hasReader).each(RESUME_FORMATS)('PDF, in %s', async (format) => {
    const settings = settingsFor(format);
    // From a file: given through a pipe, the reader sometimes never finishes.
    const folder = mkdtempSync(join(tmpdir(), 'rolish-read-back-'));
    onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
    const file = join(folder, 'resume.pdf');
    writeFileSync(file, await layoutPdf(layoutOf(ASHA, settings, { now: NOW }), settings));
    for (const mode of [[], ['-layout']]) {
      const read = spawnSync('pdftotext', [...mode, file, '-'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        encoding: 'utf8',
        // A reader that gets stuck fails its test, and does not hold up all the others.
        timeout: 10_000,
      });
      expect(read.status).toBe(0);
      if (mode.length === 0) expectWhole(format, read.stdout);
      else expect(read.stdout).not.toMatch(/[^\s/.@]{30,}/);
    }
  });

  // The PDF library can fold a row that is cut near its top, and lay its lines over each other.
  it.skipIf(!hasReader).each(RESUME_FORMATS)('no word lies on another, in %s', async (format) => {
    const folder = mkdtempSync(join(tmpdir(), 'rolish-read-back-'));
    onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
    for (const [name, source] of Object.entries({ ASHA, ASHA_LONG })) {
      const file = join(folder, `${name}.pdf`);
      writeFileSync(
        file,
        await layoutPdf(layoutOf(source, { ...ASHA_FULL, format }, { now: NOW }), ASHA_FULL),
      );
      const { stdout } = spawnSync('pdftotext', ['-bbox', file, '-'], {
        encoding: 'utf8',
        timeout: 10_000,
      });
      const pages = stdout.split('<page ').slice(1);
      expect(pages.length).toBeGreaterThan(0);
      for (const page of pages) {
        const words = [
          ...page.matchAll(
            /xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">(.*?)</g,
          ),
        ].map(([, left, top, right, foot, text]) => ({
          left: Number(left),
          top: Number(top),
          right: Number(right),
          foot: Number(foot),
          text,
        }));
        words.forEach((one, at) => {
          expect(one.right, one.text).toBeLessThan(596);
          expect(one.foot, one.text).toBeLessThan(842);
          for (const two of words.slice(at + 1)) {
            const wide = Math.min(one.right, two.right) - Math.max(one.left, two.left);
            const tall = Math.min(one.foot, two.foot) - Math.max(one.top, two.top);
            const small = Math.min(one.foot - one.top, two.foot - two.top);
            if (wide > 1.5 && tall > small * 0.45) expect(`${one.text} on ${two.text}`).toBe('');
          }
        });
      }
    }
  });
});
