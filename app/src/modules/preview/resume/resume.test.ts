import { describe, expect, it } from 'vitest';
import { writeZip } from '@/lib/zip';
import { buildResume } from '@/modules/resumes/build';
import { toDocx } from '@/modules/resumes/docx';
import { ASHA } from '@/modules/resumes/fixtures';
import { resumePdf } from '@/modules/resumes/pdf';
import { DEFAULT_SETTINGS, RESUME_FORMATS } from '@/modules/resumes/types';
import { makePdf } from '@/test/pdf';
import { headingOf } from './lines';
import { readPdfRows } from './pdf';
import { readResumeFile, readResumeText } from './index';

const DEEDS = ASHA.experience
  .flatMap((job) => job.highlights)
  .map((each) => (typeof each === 'string' ? each : (each as { text: string }).text));
const textOf = async (bytes: Uint8Array) => (await readResumeFile(bytes)).map((line) => line.text);
const W = '<w:document xmlns:w="w"><w:body>';
const docx = (body: string) => writeZip([{ name: 'word/document.xml', content: W + body }]);
const LONG =
  'Led pricing for 3 markets and wrote down what each of them paid, week by week and shop by shop, for more than a year.';

describe('reading a visitor’s resume', () => {
  it.each(RESUME_FORMATS)('PDF: every line comes back whole, in %s', async (format) => {
    const settings = { ...DEFAULT_SETTINGS, format };
    const pdf = new Uint8Array(await resumePdf(buildResume(ASHA, settings), settings));
    const lines = await readResumeFile(pdf);
    for (const deed of DEEDS)
      expect(lines.filter((line) => line.text === deed).map((line) => line.section)).toEqual([
        'done',
      ]);
  });

  it('Word: every line comes back whole', async () => {
    const lines = await textOf(toDocx(buildResume(ASHA, DEFAULT_SETTINGS), DEFAULT_SETTINGS));
    for (const deed of DEEDS) expect(lines).toContain(deed);
  });

  it('Word: a text box once, list items, tabs and signs', async () => {
    const lines = await textOf(
      docx(
        `<w:p><w:r><w:t>${LONG}</w:t></w:r></w:p>` +
          '<w:p><w:pPr><w:numPr/></w:pPr><w:r><w:t>Cut A&amp;B</w:t><w:tab/><w:t>costs &#8377;5</w:t></w:r></w:p>' +
          '<mc:AlternateContent><mc:Choice><w:p><w:r><w:t>Once only</w:t></w:r></w:p></mc:Choice>' +
          '<mc:Fallback><w:p><w:r><w:t>Once only</w:t></w:r></w:p></mc:Fallback></mc:AlternateContent>' +
          '<w:p><w:r><w:instrText>HYPERLINK</w:instrText><w:delText>gone</w:delText></w:r></w:p>',
      ),
    );
    expect(lines).toEqual([LONG, 'Cut A&B costs ₹5', 'Once only']);
  });

  it('says what is wrong with a file it cannot use, and offers another way', async () => {
    for (const [bytes, message] of [
      [makePdf([]), 'may be a scan or a photo. Paste the text instead.'],
      [makePdf(['Asha Sample']), 'only a few words'],
      [
        new TextEncoder().encode('%PDF-1.7 and then nothing of the kind'),
        'could not open that PDF',
      ],
      [writeZip([{ name: 'a.txt', content: 'x' }]), 'could not open that Word file'],
      [docx('<w:p/>'), 'found no words in that Word file'],
      [new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2]), 'older Word file (.doc)'],
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 'PDF or a Word file'],
      [new Uint8Array(), 'PDF or a Word file'],
    ] as const)
      await expect(readResumeFile(bytes)).rejects.toMatchObject({
        code: 'validation',
        message: expect.stringContaining(message),
      });
  });

  it('gives up on a Word file that unpacks without end', async () => {
    const bomb = docx(`<w:p><w:r><w:t>${'a'.repeat(5_000_000)}`);
    expect(bomb.length).toBeLessThan(20_000);
    await expect(readResumeFile(bomb)).rejects.toThrow('could not open that Word file');
    const start = performance.now();
    await readResumeFile(docx('<'.repeat(1_900_000))).catch(() => undefined);
    expect(performance.now() - start).toBeLessThan(3000);
  });

  it('stops a PDF that takes too long, and one with too many pages', async () => {
    expect(await readPdfRows(makePdf([LONG]), 1)).toEqual({ problem: 'too_slow' });
    const pages = Array.from({ length: 16 }, (_, index) => index + 3);
    const many = [
      '%PDF-1.4',
      '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj',
      `2 0 obj\n<< /Type /Pages /Kids [${pages.map((id) => `${id} 0 R`).join(' ')}] /Count 16 >>\nendobj`,
      ...pages.map(
        (id) => `${id} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 9 9] >>\nendobj`,
      ),
      'trailer\n<< /Root 1 0 R /Size 19 >>\n%%EOF',
    ].join('\n');
    expect(await readPdfRows(new TextEncoder().encode(many))).toEqual({ problem: 'too_long' });
  });

  it('puts pasted lines together where a page had cut them, and only there', () => {
    const lines = readResumeText(
      `EXPERIENCE\r\n• Led the pricing work for three markets in the north and the\r\nsouth of India\r\n• Cut refunds\u200b by 8%\r\nWorked with sales on what shops ask for most\r\nS K I L L S\r\nSQL, Figma`,
    );
    expect(lines).toEqual([
      {
        text: 'Led the pricing work for three markets in the north and the south of India',
        section: 'done',
      },
      { text: 'Cut refunds by 8%', section: 'done' },
      { text: 'Worked with sales on what shops ask for most', section: 'done' },
      { text: 'SQL, Figma', section: 'skills' },
    ]);
    expect(() => readResumeText('Hello')).toThrow('only a few words');
    expect(() => readResumeText('a'.repeat(50_001))).toThrow('too long');
  });

  it.each([
    ['WORK EXPERIENCE', 'done'],
    ['Professional Experience:', 'done'],
    ['Projects', 'done'],
    ['Key Skills', 'skills'],
    ['Skills & Tools', 'skills'],
    ['Career Objective', 'other'],
    ['Education and Certifications', 'other'],
    ['Declaration', 'other'],
    ['Senior Product Manager', null],
    ['Led projects', null],
  ])('%s', (line, section) => expect(headingOf(line)).toBe(section));
});
