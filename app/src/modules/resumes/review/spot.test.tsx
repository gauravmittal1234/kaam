import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildResume } from '../build';
import { ResumeSheet } from '../components/ResumeSheet';
import { ASHA } from '../fixtures';
import { DEFAULT_SETTINGS, RESUME_FORMATS, type ResumeFormat } from '../types';
import { spotOf } from './spot';

const contact = { email: 'asha@candidates.example', phone: '98000 00000', city: '', links: [] };

function draw(format: ResumeFormat, hasContact = true): string {
  const settings = {
    ...DEFAULT_SETTINGS,
    format,
    contact: hasContact ? contact : { email: '', phone: '', city: '', links: [] },
  };
  return renderToStaticMarkup(
    <ResumeSheet
      document={buildResume(ASHA, settings)}
      look={settings}
      contactNote="Your email and phone go here"
    />,
  );
}
/** What stands in the elements with this name, as words. */
const inSpot = (html: string, name: string): string[] =>
  [...html.matchAll(new RegExp(`<(\\w+)[^>]*data-spot="${name}"[^>]*>(.*?)</\\1>`, 'gs'))].map(
    ([, , inner = '']) =>
      inner
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
  );

describe.each(RESUME_FORMATS)('advice on the %s template', (format) => {
  it('points at the contact details for email and phone, never at the headline', () => {
    const spot = spotOf({ kind: 'contact' }, ASHA, DEFAULT_SETTINGS);
    expect(spot?.within[0]).toBe('[data-spot="contact"]');
    const [found, ...others] = inSpot(draw(format), 'contact');
    expect(found).toContain(contact.email);
    expect(found).toContain(contact.phone);
    expect(others).toEqual([]);
  });

  it('has a place for them while there are none', () => {
    expect(inSpot(draw(format, false), 'contact')).toEqual(['Your email and phone go here']);
  });

  it('points at the headline itself', () => {
    expect(inSpot(draw(format), 'headline')).toEqual([ASHA.headline]);
  });

  it('points at the job by its title, wherever the template puts it', () => {
    const jobs = inSpot(draw(format), 'job');
    for (const job of ASHA.experience)
      expect(jobs.filter((it) => it === job.title)).toHaveLength(1);
  });

  it('has the summary and the skills as parts of their own', () => {
    for (const part of ['summary', 'skills']) {
      expect(draw(format)).toContain(`data-part="${part}"`);
    }
  });
});

describe('white letters', () => {
  it('are known on the two templates with a dark band, and only there', () => {
    const dark = RESUME_FORMATS.filter((format) => draw(format).includes('data-dark'));
    expect(dark).toEqual(['modern', 'studio']);
  });
});
