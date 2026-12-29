import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Sheet } from '../components/Sheet';
import { ASHA } from '../fixtures';
import { layoutOf } from '../layout';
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
    <Sheet
      layout={layoutOf(ASHA, settings, { now: { year: 2026, month: 12 } })}
      accent="ink"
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

/** Told in sentences or picked out, so there is no single place to point at. */
const IN_PROSE: ResumeFormat[] = ['biography', 'handbill'];
/** The summary is the last row of a table, or the letter itself. */
const JOINED: ResumeFormat[] = ['bschool', 'letter'];

describe.each(RESUME_FORMATS)('advice on the %s template', (format) => {
  it('points at the contact details for email and phone, never at the headline', () => {
    const spot = spotOf({ kind: 'contact' }, ASHA, DEFAULT_SETTINGS);
    expect(spot?.within[0]).toBe('[data-spot="contact"]');
    const found = inSpot(draw(format), 'contact').join(' ');
    expect(found).toContain(contact.email);
    expect(found).toContain(contact.phone);
  });

  it('has a place for them while there are none', () => {
    expect(inSpot(draw(format, false), 'contact')).toEqual(['Your email and phone go here']);
  });

  it('points at the headline itself', () => {
    // Two put the course or nothing under the name: then the name stands for it.
    const found = inSpot(draw(format), 'headline');
    if (found.length === 0) expect(draw(format)).toContain('data-spot="name"');
    else expect(found).toEqual([ASHA.headline]);
  });

  it('points at the job by its title, wherever the template puts it', () => {
    if (IN_PROSE.includes(format)) return;
    const jobs = inSpot(draw(format), 'job');
    for (const job of ASHA.experience)
      expect(jobs.filter((it) => it === job.title)).toHaveLength(1);
  });

  it('has the summary and the skills as parts of their own', () => {
    if (IN_PROSE.includes(format) || JOINED.includes(format)) return;
    for (const part of ['summary', 'skills']) {
      expect(draw(format)).toContain(`data-part="${part}"`);
    }
  });
});
