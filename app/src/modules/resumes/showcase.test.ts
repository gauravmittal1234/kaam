import { describe, expect, it } from 'vitest';
import { videoLink } from './link';
import {
  MAX_STORIES,
  newStory,
  NO_SHOWCASE,
  picturesIn,
  publicShowcase,
  showcaseOf,
  showcaseSchema,
} from './showcase';
import { DEFAULT_SETTINGS, resumeSettingsSchema } from './types';

const told = { title: 'The slow desk', problem: 'A queue', action: 'Moved it', result: 'Faster' };
const before = {
  ...DEFAULT_SETTINGS,
  special: { ...DEFAULT_SETTINGS.special, stories: [told] },
};

describe('what a person adds to their page', () => {
  it('starts from the stories they had, and never writes over what they wrote since', () => {
    expect(showcaseOf(before).stories).toMatchObject([
      { title: 'The slow desk', problem: 'A queue', did: 'Moved it', changed: 'Faster' },
    ]);
    const showcase = { ...NO_SHOWCASE, stories: [{ ...newStory('b2'), title: 'New' }] };
    expect(showcaseOf({ ...before, showcase }).stories.map((story) => story.title)).toEqual([
      'New',
    ]);
    // All of them deleted is an answer too.
    expect(showcaseOf({ ...before, showcase: NO_SHOWCASE }).stories).toEqual([]);
  });

  it('is kept as typed, half written or not', () => {
    const showcase = showcaseSchema.parse({
      ...NO_SHOWCASE,
      intro: 'I make paying simple.',
      stories: [{ ...newStory('a1'), title: 'Half' }],
      video: 'not yet a link',
    });
    expect(resumeSettingsSchema.parse({ ...DEFAULT_SETTINGS, showcase }).showcase).toEqual(
      showcase,
    );
  });

  it('has a most of everything', () => {
    const stories = Array.from({ length: MAX_STORIES + 1 }, (_, at) => newStory(`s${at}`));
    expect(showcaseSchema.safeParse({ ...NO_SHOWCASE, stories }).success).toBe(false);
    const long = { ...NO_SHOWCASE, intro: 'a'.repeat(201) };
    expect(showcaseSchema.safeParse(long).success).toBe(false);
  });

  it('goes on the page only where something is said, and only with safe links', () => {
    expect(publicShowcase(NO_SHOWCASE)).toBeNull();
    const id = '0123456789abcdef0123456789abcdef';
    const page = publicShowcase({
      ...NO_SHOWCASE,
      video: 'https://evil.example/watch?v=1',
      good: [{ what: '', proof: '' }],
      how: [{ question: 'What do you do first?', answer: '' }],
      stories: [
        {
          ...newStory('a1'),
          title: 'Told',
          did: 'Did it',
          pictures: [{ id, isTall: false, caption: '' }],
          links: [
            { text: 'Bad', href: 'javascript:alert(1)' },
            { text: 'Good', href: 'https://files.example.test/a.pdf' },
          ],
        },
        newStory('b2'),
      ],
    });
    expect(page?.stories).toHaveLength(1);
    expect(page?.stories[0]?.links.map((link) => link.text)).toEqual(['Good']);
    expect(page?.good).toEqual([]);
    expect(page?.how).toEqual([]);
    expect(JSON.stringify(page)).not.toMatch(/evil|javascript/);
    expect(picturesIn(page)).toEqual([id]);
  });
});

describe('a video link', () => {
  it.each([
    ['https://www.youtube.com/watch?v=abc123', 'YouTube'],
    ['https://youtu.be/abc123', 'YouTube'],
    ['vimeo.com/123456', 'Vimeo'],
  ])('%s is one of %s', (typed, site) => expect(videoLink(typed)?.site).toBe(site));
  it.each([
    '',
    'https://youtube.com.evil.example/watch?v=abc123',
    'https://evil.example/youtube.com/watch',
    'javascript:alert(1)//youtube.com/watch?v=abc123',
    'https://me@evil.example/?youtube.com',
  ])('"%s" is not', (typed) => expect(videoLink(typed)).toBeNull());
});
