import { createHash } from 'node:crypto';
import { errors } from '@/lib/errors';
import { PDF_TYPE } from './files';
import { layoutPdf } from './pdf';
import { drawResume, type MadeFile } from './settings';
import type { ResumeSource } from './types';

/**
 * A resume for the person's own profile on a job site, where every recruiter can open it. It is
 * aimed at no job, and its name says who they are and nothing else.
 */

/** "Asha-Sample-Resume.pdf": letters that every upload field takes. */
export function plainFileName(person: string): string {
  const name = person
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return `${name ? `${name}-` : ''}Resume.pdf`;
}

async function drawn(userId: number, source: ResumeSource | null) {
  const pages = await drawResume(userId, null, source && { source, company: '' });
  if (!pages) return null;
  const { layout, settings, photo } = pages;
  const version = createHash('sha256')
    .update(JSON.stringify([layout, settings.accent]))
    .update(photo ?? '')
    .digest('hex');
  return { layout, accent: settings.accent, photo, version, name: plainFileName(layout.name) };
}

/** Which file it would be, without making it. `source` null: their resume as they set it up. */
export async function describeProfileFile(
  userId: number,
  source: ResumeSource | null,
): Promise<{ name: string; version: string } | null> {
  const file = await drawn(userId, source);
  return file && { name: file.name, version: file.version };
}

export async function makeProfileFile(
  userId: number,
  source: ResumeSource | null,
  maxBytes: number,
): Promise<(MadeFile & { version: string }) | null> {
  const file = await drawn(userId, source);
  if (!file) return null;
  const { layout, accent, name, version } = file;
  let bytes = await layoutPdf(layout, { accent, photo: file.photo });
  // Only a photo makes a resume this heavy.
  if (bytes.length >= maxBytes && file.photo)
    bytes = await layoutPdf(layout, { accent, photo: null });
  if (bytes.length >= maxBytes) throw errors.conflict('This resume is too large for the site.');
  return { name, type: PDF_TYPE, bytes, version };
}
