'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Field, Icon, TextAreaField, useReorder } from '@/components/ui';
import { safeLink, videoLink } from '../link';
import {
  isTold,
  MAX_GOOD,
  MAX_HOW,
  MAX_STORIES,
  MAX_STORY_LINKS,
  newStory,
  SHOWCASE_LIMITS,
  type Showcase,
  type ShowStory,
} from '../showcase';
import type { WebArt } from '../web-resume/read';
import { StoryPictures } from './StoryPictures';
import own from './showcase.module.css';
import styles from './web-editor.module.css';

const L = SHOWCASE_LIMITS;
/** To begin with. The person can ask themself anything else. */
const QUESTIONS = [
  'What do you do first?',
  'How do you work with others?',
  'What are you proud of?',
  'What are you looking for next?',
];

const oneLine = (text: string) => text.replace(/\s*\n\s*/g, ' ');
const without = <Item,>(list: readonly Item[], at: number) => list.filter((_, each) => each !== at);
const withAt = <Item,>(list: readonly Item[], at: number, change: Partial<Item>) =>
  list.map((item, each) => (each === at ? { ...item, ...change } : item));

type Pictures = NonNullable<WebArt['pictures']>;

/**
 * What a person adds beyond their resume: their work told as stories, what they are good at, how
 * they work. One story is on the screen at a time, and the page beside it shows that story.
 */
export function ShowcaseFields({
  question,
  showcase,
  pictures,
  openStory,
  onOpenStory,
  onChange,
  onPicture,
  onPictureGone,
}: {
  /** What is asked first, when there is something to ask. */
  question: ReactNode;
  showcase: Showcase;
  /** Where the kept pictures are, by name. */
  pictures: Pictures;
  /** The story being written. Null: the list of all of it. */
  openStory: string | null;
  onOpenStory: (id: string | null) => void;
  onChange: (update: (showcase: Showcase) => Showcase) => void;
  onPicture: (id: string) => void;
  onPictureGone: (id: string) => void;
}) {
  const at = showcase.stories.findIndex((story) => story.id === openStory);
  const story = showcase.stories[at];
  const top = useRef<HTMLDivElement>(null);
  const opened = useRef(openStory);
  // Between the list and a story the keyboard goes along, to the first thing there is.
  useEffect(() => {
    if (opened.current === openStory) return;
    const before = opened.current;
    opened.current = openStory;
    const next = openStory
      ? top.current?.querySelector<HTMLElement>('input, textarea')
      : top.current?.querySelector<HTMLElement>(`[data-open-story="${before}"]`);
    next?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: 'nearest' });
  }, [openStory]);

  if (story) {
    return (
      <div ref={top} className={own.fields}>
        <StoryFields
          story={story}
          place={`Story ${at + 1} of ${showcase.stories.length}`}
          pictures={pictures}
          onBack={() => onOpenStory(null)}
          onChange={(update) =>
            onChange((now) => ({
              ...now,
              stories: now.stories.map((each) => (each.id === story.id ? update(each) : each)),
            }))
          }
          onRemove={() => {
            onOpenStory(null);
            onChange((now) => ({
              ...now,
              stories: now.stories.filter((each) => each.id !== story.id),
            }));
          }}
          onPicture={onPicture}
          onPictureGone={onPictureGone}
        />
      </div>
    );
  }
  const add = () => {
    const id = Date.now().toString(36);
    onChange((now) => ({ ...now, stories: [...now.stories, newStory(id)] }));
    onOpenStory(id);
  };
  const { good, how, video } = showcase;
  return (
    <div ref={top} className={own.fields}>
      {question}
      <StoryList
        stories={showcase.stories}
        pictures={pictures}
        onOpen={onOpenStory}
        onOrder={(stories) => onChange((now) => ({ ...now, stories }))}
        onAdd={add}
      />
      <section>
        <TextAreaField
          label="You in one line"
          name="intro"
          rows={3}
          maxLength={L.intro}
          value={showcase.intro}
          placeholder="I help small shops get paid the same day."
          onChange={(event) => {
            const intro = oneLine(event.target.value);
            onChange((now) => ({ ...now, intro }));
          }}
        />
      </section>
      <section>
        <h3>Good at</h3>
        {good.map((one, index) => (
          <div key={index} className={own.pair}>
            <Field
              label={`Strength ${index + 1}`}
              name={`good-${index}`}
              maxLength={L.what}
              value={one.what}
              placeholder="Pricing"
              onChange={(event) => {
                const what = event.target.value;
                onChange((now) => ({ ...now, good: withAt(now.good, index, { what }) }));
              }}
            />
            <Field
              label="What shows it"
              name={`proof-${index}`}
              maxLength={L.proof}
              value={one.proof}
              placeholder="Cut time to sell from 34 days to 21"
              onChange={(event) => {
                const proof = event.target.value;
                onChange((now) => ({ ...now, good: withAt(now.good, index, { proof }) }));
              }}
            />
            <Remove
              label={`Remove strength ${index + 1}`}
              onClick={() => onChange((now) => ({ ...now, good: without(now.good, index) }))}
            />
          </div>
        ))}
        {good.length < MAX_GOOD ? (
          <Add
            onClick={() =>
              onChange((now) => ({ ...now, good: [...now.good, { what: '', proof: '' }] }))
            }
          >
            Add a strength
          </Add>
        ) : null}
      </section>
      <section>
        <h3>How you work</h3>
        {how.map((one, index) => (
          <div key={index} className={own.pair}>
            <Field
              label={`Question ${index + 1}`}
              name={`question-${index}`}
              maxLength={L.question}
              value={one.question}
              onChange={(event) => {
                const question = event.target.value;
                onChange((now) => ({ ...now, how: withAt(now.how, index, { question }) }));
              }}
            />
            <TextAreaField
              label="Your answer"
              name={`answer-${index}`}
              rows={3}
              maxLength={L.answer}
              value={one.answer}
              onChange={(event) => {
                const answer = event.target.value;
                onChange((now) => ({ ...now, how: withAt(now.how, index, { answer }) }));
              }}
            />
            <Remove
              label={`Remove question ${index + 1}`}
              onClick={() => onChange((now) => ({ ...now, how: without(now.how, index) }))}
            />
          </div>
        ))}
        {how.length < MAX_HOW ? (
          <Add
            onClick={() =>
              onChange((now) => {
                const asked = new Set(now.how.map((one) => one.question));
                const question = QUESTIONS.find((each) => !asked.has(each)) ?? '';
                return { ...now, how: [...now.how, { question, answer: '' }] };
              })
            }
          >
            Add a question
          </Add>
        ) : null}
      </section>
      <section>
        <Field
          label="Video"
          name="video"
          type="url"
          inputMode="url"
          maxLength={200}
          value={video}
          placeholder="youtube.com/watch?v="
          hint="A YouTube or Vimeo link. It opens in a new tab."
          error={video.trim() && !videoLink(video) ? 'Use a YouTube or Vimeo link.' : null}
          onChange={(event) => {
            const typed = event.target.value;
            onChange((now) => ({ ...now, video: typed }));
          }}
        />
      </section>
    </div>
  );
}

function StoryList({
  stories,
  pictures,
  onOpen,
  onOrder,
  onAdd,
}: {
  stories: ShowStory[];
  pictures: Pictures;
  onOpen: (id: string) => void;
  onOrder: (stories: ShowStory[]) => void;
  onAdd: () => void;
}) {
  const list = useReorder<HTMLOListElement>(stories.map((story) => story.id).join());
  const [said, setSaid] = useState('');
  const move = (at: number, way: 1 | -1) => {
    const next = [...stories];
    const [story] = next.splice(at, 1);
    if (!story) return;
    next.splice(at + way, 0, story);
    onOrder(next);
    setSaid(`${story.title || 'This story'} is number ${at + way + 1} of ${next.length}.`);
  };
  return (
    <section>
      <h3>Work stories</h3>
      <p className={styles.small}>What was wrong, what you did, what changed.</p>
      {stories.length > 0 ? (
        <ol ref={list} className={own.stories}>
          {stories.map((story, at) => {
            const name = story.title.trim() || `Story ${at + 1}`;
            const face = pictures[story.pictures[0]?.id ?? ''];
            return (
              <li key={story.id} data-move-key={story.id}>
                <button
                  type="button"
                  className={own.open}
                  data-open-story={story.id}
                  onClick={() => onOpen(story.id)}
                >
                  <span className={own.thumb}>
                    {face ? (
                      // eslint-disable-next-line @next/next/no-img-element -- the person's own, from our route
                      <img src={face} alt="" width={56} height={42} />
                    ) : (
                      <Icon name="text" size="sm" />
                    )}
                  </span>
                  <span>
                    <b>{name}</b>
                    {isTold(story) ? null : <small>Not on your page yet</small>}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Move ${name} up`}
                  disabled={at === 0}
                  onClick={() => move(at, -1)}
                >
                  <Icon name="down" size="sm" />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${name} down`}
                  disabled={at === stories.length - 1}
                  onClick={() => move(at, 1)}
                >
                  <Icon name="down" size="sm" />
                </button>
              </li>
            );
          })}
        </ol>
      ) : null}
      {stories.length < MAX_STORIES ? <Add onClick={onAdd}>Add a story</Add> : null}
      <p className="visually-hidden" role="status">
        {said}
      </p>
    </section>
  );
}

function StoryFields({
  story,
  place,
  pictures,
  onBack,
  onChange,
  onRemove,
  onPicture,
  onPictureGone,
}: {
  story: ShowStory;
  place: string;
  pictures: Pictures;
  onBack: () => void;
  onChange: (update: (story: ShowStory) => ShowStory) => void;
  onRemove: () => void;
  onPicture: (id: string) => void;
  onPictureGone: (id: string) => void;
}) {
  const [isSure, setIsSure] = useState(false);
  const set = (values: Partial<ShowStory>) => onChange((now) => ({ ...now, ...values }));
  const hasMore = Boolean(story.role || story.when || story.next || story.links.length > 0);
  const [isMore, setIsMore] = useState(hasMore);
  return (
    <>
      <div className={own.head}>
        <Button size="sm" variant="ghost" onClick={onBack}>
          <Icon name="back" size="sm" />
          All stories
        </Button>
        <span className={styles.small}>{place}</span>
      </div>
      <Field
        label="Name of the story"
        name="story-title"
        maxLength={L.title}
        value={story.title}
        placeholder="A scooter check at your gate"
        onChange={(event) => set({ title: event.target.value })}
      />
      <TextAreaField
        label="In one line"
        name="story-line"
        rows={2}
        maxLength={L.line}
        value={story.line}
        placeholder="Sellers would not ride to a store, so we went to them."
        onChange={(event) => set({ line: oneLine(event.target.value) })}
      />
      <StoryPictures
        pictures={story.pictures}
        urls={pictures}
        onChange={(update) => onChange((now) => ({ ...now, pictures: update(now.pictures) }))}
        onSaved={onPicture}
        onGone={onPictureGone}
      />
      <TextAreaField
        label="The problem"
        name="story-problem"
        rows={4}
        maxLength={L.problem}
        value={story.problem}
        onChange={(event) => set({ problem: event.target.value })}
      />
      <TextAreaField
        label="What you did"
        name="story-did"
        rows={5}
        maxLength={L.did}
        value={story.did}
        onChange={(event) => set({ did: event.target.value })}
      />
      <fieldset className={own.result}>
        <legend>The result in numbers</legend>
        <Field
          label="Before"
          name="story-before"
          maxLength={L.before}
          value={story.before}
          placeholder="34 days"
          onChange={(event) => set({ before: event.target.value })}
        />
        <Field
          label="After"
          name="story-after"
          maxLength={L.after}
          value={story.after}
          placeholder="21 days"
          onChange={(event) => set({ after: event.target.value })}
        />
        <Field
          label="Of what"
          name="story-measure"
          maxLength={L.measure}
          value={story.measure}
          placeholder="to sell a vehicle"
          onChange={(event) => set({ measure: event.target.value })}
        />
      </fieldset>
      <TextAreaField
        label="What changed"
        name="story-changed"
        rows={3}
        maxLength={L.changed}
        value={story.changed}
        onChange={(event) => set({ changed: event.target.value })}
      />
      {isMore ? (
        <>
          <Field
            label="Your role"
            name="story-role"
            maxLength={L.role}
            value={story.role}
            placeholder="Product lead, Kestrel Mobility"
            onChange={(event) => set({ role: event.target.value })}
          />
          <Field
            label="When"
            name="story-when"
            maxLength={L.when}
            value={story.when}
            placeholder="2023 to 2024"
            onChange={(event) => set({ when: event.target.value })}
          />
          <TextAreaField
            label="What you would do differently"
            name="story-next"
            rows={3}
            maxLength={L.next}
            value={story.next}
            onChange={(event) => set({ next: event.target.value })}
          />
          <section>
            <h3>Links</h3>
            {story.links.map((link, index) => (
              <div key={index} className={own.pair}>
                <Field
                  label={`Link ${index + 1}`}
                  name={`link-${index}`}
                  type="url"
                  inputMode="url"
                  maxLength={200}
                  value={link.href}
                  placeholder="https://"
                  error={link.href.trim() && !safeLink(link.href) ? 'Check the link.' : null}
                  onChange={(event) => {
                    const href = event.target.value;
                    onChange((now) => ({ ...now, links: withAt(now.links, index, { href }) }));
                  }}
                />
                <Field
                  label="What it is"
                  name={`link-text-${index}`}
                  maxLength={L.linkText}
                  value={link.text}
                  placeholder="The launch plan"
                  onChange={(event) => {
                    const text = event.target.value;
                    onChange((now) => ({ ...now, links: withAt(now.links, index, { text }) }));
                  }}
                />
                <Remove
                  label={`Remove link ${index + 1}`}
                  onClick={() => onChange((now) => ({ ...now, links: without(now.links, index) }))}
                />
              </div>
            ))}
            {story.links.length < MAX_STORY_LINKS ? (
              <Add
                onClick={() =>
                  onChange((now) => ({ ...now, links: [...now.links, { text: '', href: '' }] }))
                }
              >
                Add a file or page
              </Add>
            ) : null}
          </section>
        </>
      ) : (
        <Add onClick={() => setIsMore(true)}>Role, dates and links</Add>
      )}
      <div className={own.last}>
        <Button size="sm" onClick={onBack}>
          Done
        </Button>
        {isSure ? (
          <>
            <Button size="sm" variant="danger" onClick={onRemove}>
              Delete this story
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setIsSure(false)}>
              Keep it
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setIsSure(true)}>
            Delete
          </Button>
        )}
      </div>
    </>
  );
}

function Add({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <Button size="sm" variant="outline" className={own.add} onClick={onClick}>
      <Icon name="plus" size="sm" />
      {children}
    </Button>
  );
}

function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className={own.remove} aria-label={label} title={label} onClick={onClick}>
      <Icon name="x" size="sm" />
    </button>
  );
}
