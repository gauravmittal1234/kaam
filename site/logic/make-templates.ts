// Makes the files and pictures of /resume-templates/ and /resume/... from templates.json, with the
// app's own code for PDF and Word. Run it only when the words or the app's templates change; what it
// makes is kept in the repository. Needs `npm ci` in app/ and poppler (pdftoppm) and LibreOffice (soffice). From the app folder:
//   npx tsx --tsconfig tsconfig.json ../site/logic/make-templates.ts
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { educationKey } from '../../app/src/modules/resumes/build';
import { draw, factsOf } from '../../app/src/modules/resumes/layout';
import { toDocx } from '../../app/src/modules/resumes/layout/to-docx';
import { layoutPdf } from '../../app/src/modules/resumes/pdf';
import { DEFAULT_SETTINGS, NO_SPECIAL, type ResumeAccent, type ResumeFormat, type ResumeSource } from '../../app/src/modules/resumes/types';

/** The month the open jobs run to. Fixed, so that the same words always make the same files. */
const NOW = { year: 2026, month: 12 };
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
    special: { ...NO_SPECIAL, ...p.special, personal: { ...NO_SPECIAL.personal, ...p.special?.personal } },
  };
  const aim = p.aim ? { roleId: 0, because: 'fits' as const, asks: [], ...p.aim } : null;
  const facts = factsOf(source, settings, { aim, now: NOW });
  // The phone number is not a real one, so it must not be something to press.
  facts.contact = facts.contact.map((c) => (c.kind === 'phone' ? { ...c, href: null } : c));
  return { layout: draw(facts, format), look: { accent } };
}
async function write(name: string, person: string, format: ResumeFormat, accent: ResumeAccent) {
  const { layout, look } = made(person, format, accent), pdf = join(site, 'content/files', `${name}.pdf`);
  writeFileSync(pdf, await layoutPdf(layout, look));
  writeFileSync(join(site, 'content/files', `${name}.docx`), toDocx(layout, look));
  return pdf;
}
/** The first page as a picture, sharp on a phone and on a dense screen. */
async function picture(pdf: string, to: string, ...widths: [number, string][]) {
  const folder = mkdtempSync(join(tmpdir(), 'rolish-picture-'));
  try {
    execFileSync('pdftoppm', ['-r', '220', '-f', '1', '-l', '1', '-png', '-singlefile', pdf, join(folder, 'page')]);
    for (const [width, end] of widths)
      await sharp(join(folder, 'page.png')).resize({ width }).webp({ quality: 80, effort: 6, smartSubsample: true }).toFile(join(site, 'img/templates', `${to}${end}.webp`));
  } finally { rmSync(folder, { recursive: true, force: true }); }
}
async function main() {
  for (const folder of ['content/files/templates', 'content/files/roles', 'img/templates']) mkdirSync(join(site, folder), { recursive: true });
  for (const t of data.templates) await picture(await write(`templates/${t.id}`, t.person, t.id, t.accent), t.id, [560, ''], [1100, '-large']);
  for (const [role, r] of Object.entries<any>(data.roles))
    for (const format of r.files)
      await picture(await write(`roles/${role}-${format}`, r.person, format, data.templates.find((t: any) => t.id === format).accent), `${role}-${format}`, [640, ''], [1100, '-large']);
  // One Word file as it opens, so that nobody expects the look of the PDF in Word.
  const folder = mkdtempSync(join(tmpdir(), 'rolish-word-'));
  try {
    execFileSync('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', folder, join(site, 'content/files/templates/sidebar.docx')], { stdio: 'ignore' });
    await picture(join(folder, 'sidebar.pdf'), 'sidebar-word', [640, '']);
  } finally { rmSync(folder, { recursive: true, force: true }); }
}
main().catch((error) => { console.error(error); process.exit(1); });
