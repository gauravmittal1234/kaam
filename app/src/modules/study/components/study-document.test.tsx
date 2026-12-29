import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { composeStudy } from '@/modules/study';
import { parseStudy, type Study } from '@/modules/study/read';
import { PRODUCT_STUDY } from '@/test/studies';
import { StudyDocument } from './StudyDocument';

const study = composeStudy(PRODUCT_STUDY, 'product', { madeFor: 'Tidewater Pay' });
const html = (value: Study, more = {}) =>
  renderToStaticMarkup(<StudyDocument study={value} id="s" {...more} />);

describe('a case study on a screen', () => {
  it('shows every part, and each bar of the plan on its weeks', () => {
    const page = html(study, { hasContents: true });
    for (const section of study.sections.slice(1)) {
      expect(page).toContain(`id="s-${section.kind}"`);
      expect(page).toContain(`href="#s-${section.kind}"`);
    }
    expect(page).toContain('data-from="6" data-to="9"');
    expect(page).toContain('Weeks 6 to 9');
    // A style attribute would be refused by the browser.
    expect(page).not.toContain('style=');
  });

  it('opens a source only where one is known, and never runs what somebody typed', () => {
    const typed = parseStudy(
      '## The problem\nFact: <b>Shops</b> wait.\nRead at: tidewater.example\nFact: They call.',
    )!;
    const page = html(typed, { proofOf: (s: string) => (s === 'They call.' ? 'Quoted' : null) });
    expect(page.match(/<details>/g)).toHaveLength(1);
    expect(page).toContain('&lt;b&gt;Shops&lt;/b&gt;');
  });
});
