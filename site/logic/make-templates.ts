// Makes the files and pictures of /resume-templates/ and /resume/... from templates.json, with the
// app's own code for PDF and Word. Run it only when the words or the app's templates change; what it
// makes is kept in the repository. Needs `npm ci` in app/ and poppler (pdftoppm) and LibreOffice (soffice). From the app folder:
//   npx tsx --tsconfig tsconfig.json ../site/logic/make-templates.ts
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildResume, educationKey } from '../../app/src/modules/resumes/build';
import { toDocx } from '../../app/src/modules/resumes/docx';
import { resumePdf } from '../../app/src/modules/resumes/pdf';
import { DEFAULT_SETTINGS, type ResumeAccent, type ResumeFormat, type ResumeSource } from '../../app/src/modules/resumes/types';

const site = resolve(process.cwd(), '../site');
const sharp = createRequire(join(process.cwd(), 'package.json'))('sharp');
const data = JSON.parse(readFileSync(join(site, 'logic/templates.json'), 'utf8'));
const month = (text: string | null) => { const [y, m] = (text ?? '').split('-').map(Number); return [y || null, m || null] as const; };

function made(person: string, format: ResumeFormat, accent: ResumeAccent) {
  const p = data.people[person];
  const source: ResumeSource = {
    fullName: p.name, headline: p.headline, location: p.city, summary: p.summary || null, skills: p.skills,
    experience: p.jobs.map((j: any) => {
      const [startYear, startMonth] = month(j.start), [endYear, endMonth] = month(j.end);
      return { company: j.company, title: j.title, location: j.location, startYear, startMonth, endYear, endMonth, isCurrent: !j.end, highlights: j.lines };
    }),
    education: p.education.map((e: any) => ({ institution: e.place, degree: e.degree, fieldOfStudy: e.field, startYear: e.start, endYear: e.end })),
  };
  const settings = {
    ...DEFAULT_SETTINGS, format, accent,
    contact: { email: p.email, phone: p.phone, city: null, links: p.link ? [p.link] : [] },
    extras: {
      projects: (p.projects ?? []).map((x: any) => ({ title: x.title, link: x.link ?? '', dates: x.dates, points: x.lines })),
      achievements: p.achievements ?? [], certificates: p.certificates ?? [], languages: p.languages ?? [],
      marks: source.education.flatMap((e, i) => (p.education[i].marks ? [{ key: educationKey(e), text: p.education[i].marks }] : [])),
    },
  };
  const document = buildResume(source, settings);
  // The phone number is not a real one, so it must not be something to press.
  document.contact = document.contact.map((c) => (c.kind === 'phone' ? { ...c, href: null } : c));
  return { document, look: { format, accent } };
}
async function write(name: string, person: string, format: ResumeFormat, accent: ResumeAccent) {
  const { document, look } = made(person, format, accent), pdf = join(site, 'content/files', `${name}.pdf`);
  writeFileSync(pdf, await resumePdf(document, look));
  writeFileSync(join(site, 'content/files', `${name}.docx`), toDocx(document, look));
  return pdf;
}
/** The first page as a picture, sharp on a phone and on a dense screen. */
async function picture(pdf: string, to: string, width = 800) {
  const folder = mkdtempSync(join(tmpdir(), 'rolish-picture-'));
  try {
    execFileSync('pdftoppm', ['-r', '220', '-f', '1', '-l', '1', '-png', '-singlefile', pdf, join(folder, 'page')]);
    await sharp(join(folder, 'page.png')).resize({ width }).webp({ quality: 82, effort: 6, smartSubsample: true }).toFile(join(site, 'img', to));
  } finally { rmSync(folder, { recursive: true, force: true }); }
}
async function main() {
  for (const folder of ['content/files/templates', 'content/files/roles', 'img/templates']) mkdirSync(join(site, folder), { recursive: true });
  for (const t of data.templates) await picture(await write(`templates/${t.id}`, t.person, t.id, t.accent), `templates/${t.id}.webp`);
  for (const [role, r] of Object.entries<any>(data.roles))
    for (const format of r.files)
      await picture(await write(`roles/${role}-${format}`, r.person, format, data.templates.find((t: any) => t.id === format).accent), `templates/${role}-${format}.webp`, 640);
  // One Word file as it opens, so that nobody expects the look of the PDF in Word.
  const folder = mkdtempSync(join(tmpdir(), 'rolish-word-'));
  try {
    execFileSync('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', folder, join(site, 'content/files/templates/studio.docx')], { stdio: 'ignore' });
    await picture(join(folder, 'studio.pdf'), 'templates/studio-word.webp', 640);
  } finally { rmSync(folder, { recursive: true, force: true }); }
}
main().catch((error) => { console.error(error); process.exit(1); });
