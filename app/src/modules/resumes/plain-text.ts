import type { ResumeDocument } from './types';

/** A resume as plain text, for a form that takes no file. */
export function toPlainText(document: ResumeDocument): string {
  const out: string[] = [document.name];
  if (document.headline) out.push(document.headline);
  if (document.contact.length > 0) out.push(document.contact.map((item) => item.text).join(' | '));
  for (const section of document.sections) {
    out.push('');
    if (section.title) out.push(section.title.toUpperCase());
    switch (section.kind) {
      case 'summary':
        out.push(...section.paragraphs);
        break;
      case 'results':
        out.push(...section.items.map((item) => `- ${item.text} (${item.from})`));
        break;
      case 'proof':
        section.skills.forEach((skill, index) => {
          if (index > 0) out.push('');
          out.push(skill.name, ...skill.points.map((item) => `- ${item.text} (${item.from})`));
        });
        break;
      case 'experience':
        section.jobs.forEach((job, index) => {
          if (index > 0) out.push('');
          out.push([job.title, job.company].filter(Boolean).join(', '));
          const about = [job.dates, job.location, job.link?.text].filter(Boolean).join(' | ');
          if (about) out.push(about);
          out.push(...job.points.map((point) => `- ${point}`));
        });
        break;
      case 'education':
        out.push(
          ...section.entries.map((entry) =>
            [[entry.title, entry.place].filter(Boolean).join(', '), entry.marks, entry.dates]
              .filter(Boolean)
              .join(' | '),
          ),
        );
        break;
      case 'skills':
        out.push(
          ...(section.groups?.map((group) => `${group.title}: ${group.skills.join(', ')}`) ?? [
            section.skills.join(', '),
          ]),
        );
        break;
      case 'text':
        out.push(...section.lines.map((text) => (section.isList ? `- ${text}` : text)));
    }
  }
  return `${out.join('\n')}\n`;
}
