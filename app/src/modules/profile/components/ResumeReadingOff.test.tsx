import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ResumeReadingOff } from './ResumeReadingOff';

describe('ResumeReadingOff', () => {
  it('says plainly that resume reading is off and offers typing the profile in', () => {
    const html = renderToStaticMarkup(<ResumeReadingOff hasProfile={false} />);
    expect(html).toContain('switched off');
    expect(html).toContain('href="/onboarding/manual"');
    expect(html).not.toContain('type="file"');
  });

  it('sends someone who already has a profile to edit it', () => {
    const html = renderToStaticMarkup(<ResumeReadingOff hasProfile />);
    expect(html).toContain('href="/profile/edit"');
  });
});
