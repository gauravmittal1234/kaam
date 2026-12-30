import { z } from 'zod';
import { safeLink, videoLink } from './link';

/**
 * What a person adds to their page on the web in their own words: stories of their work with
 * pictures, what they are good at, how they work. All of it is theirs to leave out, and a page
 * without any of it is whole. Safe to import from client components.
 */
export const MAX_STORIES = 6;
export const MAX_PICTURES = 4;
export const MAX_STORY_LINKS = 4;
export const MAX_GOOD = 3;
export const MAX_HOW = 4;

/** The longest each may be. The editor holds to the same. */
export const SHOWCASE_LIMITS = {
  intro: 200,
  title: 160,
  line: 240,
  role: 120,
  when: 60,
  problem: 1200,
  did: 1600,
  before: 30,
  after: 30,
  measure: 120,
  changed: 1000,
  next: 800,
  caption: 140,
  linkText: 80,
  what: 60,
  proof: 160,
  question: 120,
  answer: 500,
} as const;
const typed = (max: number) => z.string().trim().max(max).default('');
const L = SHOWCASE_LIMITS;

export const LONGEST_ADDED = 200;
/** One line a person adds to one of their jobs, asked for where their resume has no figure. */
export const addedSchema = z.object({
  /** Which job or project it belongs to, as `jobKey` names it. */
  job: typed(400),
  text: typed(LONGEST_ADDED),
  /** "Not now": they are not asked again. */
  isClosed: z.boolean().default(false),
});
export type Added = z.infer<typeof addedSchema>;
export const NOTHING_ADDED: Added = addedSchema.parse({});
export const jobKey = (job: { title: string; company: string | null }): string =>
  [job.title, job.company ?? '']
    .map((text) => text.trim().replace(/\s+/g, ' ').toLowerCase())
    .join(' | ')
    .slice(0, 400)
    .trim();

/** The name of a kept picture: the last letters of its file. */
export const pictureIdSchema = z.string().regex(/^[0-9a-f]{32}$/);

const storySchema = z.object({
  /** Its own name in the editor and in the address of the page. */
  id: z.string().regex(/^[a-z0-9]{1,16}$/),
  title: typed(L.title),
  line: typed(L.line),
  role: typed(L.role),
  when: typed(L.when),
  problem: typed(L.problem),
  did: typed(L.did),
  /** "34 days" and "21 days", and what they measure: "to sell a vehicle". */
  before: typed(L.before),
  after: typed(L.after),
  measure: typed(L.measure),
  changed: typed(L.changed),
  next: typed(L.next),
  /** The first one stands on the card. */
  pictures: z
    .array(
      z.object({
        id: pictureIdSchema,
        caption: typed(L.caption),
        /** Higher than it is wide, as a phone's screen is. It is never cut to a wide one. */
        isTall: z.boolean().default(false),
      }),
    )
    .max(MAX_PICTURES)
    .default([]),
  /** As typed. One that is not an address is left out of the page. */
  links: z
    .array(z.object({ text: typed(L.linkText), href: typed(200) }))
    .max(MAX_STORY_LINKS)
    .default([]),
});
export type ShowStory = z.infer<typeof storySchema>;

export const showcaseSchema = z.object({
  intro: typed(L.intro),
  stories: z.array(storySchema).max(MAX_STORIES).default([]),
  good: z
    .array(z.object({ what: typed(L.what), proof: typed(L.proof) }))
    .max(MAX_GOOD)
    .default([]),
  how: z
    .array(z.object({ question: typed(L.question), answer: typed(L.answer) }))
    .max(MAX_HOW)
    .default([]),
  video: typed(200),
});
export type Showcase = z.infer<typeof showcaseSchema>;
export const NO_SHOWCASE: Showcase = showcaseSchema.parse({});

export const newStory = (id: string): ShowStory => storySchema.parse({ id });

/** A story as the "stories" type of resume holds it. */
export interface ToldStory {
  title: string;
  problem: string;
  action: string;
  result: string;
}
/** The same story for the page on the web. Its words are the person's, none is added. */
export const fromTold = (told: readonly ToldStory[]): ShowStory[] =>
  told.map((story, at) => ({
    ...newStory(`told${at + 1}`),
    title: story.title,
    problem: story.problem,
    did: story.action,
    changed: story.result,
  }));

/** What the editor begins with: what they added, or the stories already told for their resume. */
export const showcaseOf = (settings: {
  showcase?: Showcase;
  special: { stories: ToldStory[] };
}): Showcase =>
  settings.showcase ?? {
    ...NO_SHOWCASE,
    stories: fromTold(settings.special.stories),
  };

/** A story has a name and says at least one thing. */
export const isTold = (story: ShowStory): boolean =>
  Boolean(
    story.title.trim() &&
    [story.line, story.problem, story.did, story.changed, story.after].some((text) => text.trim()),
  );

/** What a visitor may see of it: whole things only. Null when there is nothing. */
export function publicShowcase(showcase: Showcase): Showcase | null {
  const shown: Showcase = {
    intro: showcase.intro.trim(),
    stories: showcase.stories.filter(isTold).map((story) => ({
      ...story,
      links: story.links.flatMap(({ text, href }) => {
        const address = safeLink(href);
        return address ? [{ text: text.trim(), href: address }] : [];
      }),
    })),
    good: showcase.good.filter((one) => one.what.trim()),
    how: showcase.how.filter((one) => one.question.trim() && one.answer.trim()),
    video: videoLink(showcase.video)?.href ?? '',
  };
  const isEmpty =
    !shown.intro &&
    !shown.video &&
    shown.stories.length + shown.good.length + shown.how.length === 0;
  return isEmpty ? null : shown;
}

export const picturesIn = (showcase: Showcase | null | undefined): string[] =>
  (showcase?.stories ?? []).flatMap((story) => story.pictures.map((picture) => picture.id));

/** Where the owner's own screens find them. */
export const OWN_PICTURES = '/api/resume/pictures/';
/** Each picture's address, for a page to be drawn with. */
export const pictureArt = (ids: readonly string[], base: string): Record<string, string> =>
  Object.fromEntries(ids.map((id) => [id, `${base}${id}`]));
