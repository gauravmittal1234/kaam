import { describe, expect, it } from 'vitest';
import { listZip } from '@/lib/zip';
import { buildResume } from './build';
import { toDocx } from './docx';
import { estimatePages } from './estimate';
import { ASHA } from './fixtures';
import { pitchAttachments } from './pitch-files';
import { resumePdf } from './pdf';
import { printable } from './pdf/fonts';
import { DEFAULT_SETTINGS, RESUME_FORMATS } from './types';

const contact = {
  email: 'asha@example.test',
  phone: '+91 98765 43210',
  city: null,
  links: ['linkedin.com/in/asha'],
};
const latin = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);
const pagesOf = (bytes: Uint8Array) => (latin(bytes).match(/\/Type \/Page\b/g) ?? []).length;
const LONG = {
  ...ASHA,
  fullName: 'आशा Venkatanarasimharajuvaripeta Sample-Krishnamurthy',
  experience: Array.from({ length: 4 }, () => ASHA.experience).flat(),
};

describe('the PDF', () => {
  it.each(RESUME_FORMATS)(
    'in %s is real text in our own fonts, and the same bytes twice',
    async (format) => {
      const settings = { ...DEFAULT_SETTINGS, format, contact };
      const document = buildResume(LONG, settings);
      const [one, two] = [await resumePdf(document, settings), await resumePdf(document, settings)];
      expect(Buffer.from(one).equals(Buffer.from(two))).toBe(true);
      const text = latin(one);
      expect(text).toContain('/FontFile2');
      const own = format === 'consulting' || format === 'leader' ? 'SourceSerif4' : 'Inter';
      expect(text).toMatch(new RegExp(`/BaseFont /[A-Z]{6}\\+${own}`));
      expect(text).toMatch(/\/BaseFont \/[A-Z]{6}\+NotoSansDevanagari/);
      expect(text).toContain('/ToUnicode');
      // What the screen says about the length is what the file has, within a page.
      expect(Math.abs(pagesOf(one) - estimatePages(document, format))).toBeLessThanOrEqual(1);
      expect(pagesOf(one)).toBeGreaterThan(1);
    },
  );

  it.each(RESUME_FORMATS)('in %s holds an ordinary resume on one page', async (format) => {
    const settings = { ...DEFAULT_SETTINGS, format, contact };
    expect(pagesOf(await resumePdf(buildResume(ASHA, settings), settings))).toBe(1);
  });

  it('is made even from almost nothing, and from odd characters', async () => {
    const empty = { name: '\u0000😀', headline: null, contact: [], sections: [] };
    for (const format of RESUME_FORMATS) {
      expect(pagesOf(await resumePdf(empty, { format, accent: 'ink' }))).toBe(1);
    }
    expect(printable('Grew 5% 🚀 \u202eabc © 12')).toBe('Grew 5% abc © 12');
  });
});

describe('the files of a pitch', () => {
  const words = {
    candidateName: 'Asha Sample',
    caseStudyTitle: 'An idea',
    caseStudyBody: 'The problem\nPeople leave.',
    resumeBody: 'Asha Sample\nSummary\nEight years in payments.',
    resumeContact: [{ kind: 'email' as const, text: 'asha@example.test', href: null }],
  };
  it('change when a word changes, and not otherwise', async () => {
    const [study, resume] = await pitchAttachments(words);
    expect([study?.name, resume?.name]).toEqual([
      'Asha Sample - Case study.pdf',
      'Asha Sample - Resume.pdf',
    ]);
    expect(await pitchAttachments(words)).toEqual([study, resume]);
    const other = await pitchAttachments({ ...words, caseStudyBody: 'The problem\nPeople left.' });
    expect(other[0]?.bytes).not.toEqual(study?.bytes);
    expect(other[1]).toEqual(resume);
    const moved = await pitchAttachments({ ...words, resumeContact: [] });
    expect(moved[0]).toEqual(study);
    expect(moved[1]?.bytes).not.toEqual(resume?.bytes);
  });
});

describe('the Word file', () => {
  const settings = { ...DEFAULT_SETTINGS, contact };
  const read = (bytes: Uint8Array, name: string) =>
    new TextDecoder().decode(
      listZip(bytes)
        ?.find((entry) => entry.name === name)
        ?.read(1_000_000) ?? new Uint8Array(),
    );

  it('has real headings, bullets and links, and the same bytes twice', () => {
    const document = buildResume(ASHA, settings);
    const file = toDocx(document, settings);
    expect(toDocx(document, settings).equals(file)).toBe(true);
    const body = read(file, 'word/document.xml');
    expect(body).toContain('₹4.2 crore');
    expect(body.match(/w:val="Heading1"/g)).toHaveLength(4);
    expect(body.match(/w:val="ListBullet"/g)).toHaveLength(9);
    expect(read(file, 'word/_rels/document.xml.rels')).toContain(
      'Target="https://linkedin.com/in/asha" TargetMode="External"',
    );
  });

  it('holds any text as text', () => {
    const file = toDocx(
      buildResume({ ...ASHA, fullName: '<w:p/> & "x" \u0001\ud800', headline: ']]>' }, settings),
      settings,
    );
    const body = read(file, 'word/document.xml');
    expect(body).toContain('&lt;w:p/&gt; &amp; &quot;x&quot;');
    expect(body).not.toMatch(/[\u0001\ufffd]/);
  });
});
