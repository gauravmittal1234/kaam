import { describe, expect, it } from 'vitest';
import { listZip } from '@/lib/zip';
import { buildResume } from './build';
import { toDocx } from './docx';
import { ASHA } from './fixtures';
import { pitchAttachments } from './pitch-files';
import { DEFAULT_SETTINGS } from './types';

const contact = {
  email: 'asha@example.test',
  phone: '+91 98765 43210',
  city: null,
  links: ['linkedin.com/in/asha'],
};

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

describe('the Word file of a pitch', () => {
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
