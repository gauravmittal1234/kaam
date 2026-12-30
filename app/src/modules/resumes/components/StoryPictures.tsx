'use client';

import { useRef, useState } from 'react';
import { Button, Field, Icon } from '@/components/ui';
import { MAX_PICTURES, OWN_PICTURES, SHOWCASE_LIMITS, type ShowStory } from '../showcase';
import own from './showcase.module.css';
import styles from './web-editor.module.css';

type Kept = ShowStory['pictures'];

const problemWith = async (response: Response, or: string) => {
  const answer = (await response.json().catch(() => null)) as { error?: string } | null;
  return new Error(answer?.error ?? or);
};

/** The pictures of one story: the first is its cover. */
export function StoryPictures({
  pictures,
  urls,
  onChange,
  onSaved,
  onGone,
}: {
  pictures: Kept;
  urls: Readonly<Record<string, string>>;
  onChange: (update: (pictures: Kept) => Kept) => void;
  onSaved: (id: string) => void;
  onGone: (id: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<void>) {
    setIsBusy(true);
    setError(null);
    try {
      await work();
    } catch (problem) {
      setError(
        problem instanceof TypeError
          ? 'Not saved. Check your connection.'
          : String((problem as Error).message),
      );
    }
    setIsBusy(false);
  }
  const add = (files: File[]) =>
    run(async () => {
      const room = MAX_PICTURES - pictures.length;
      for (const file of files.slice(0, room)) {
        const body = new FormData();
        body.set('picture', file);
        const response = await fetch('/api/resume/pictures', { method: 'POST', body });
        if (!response.ok)
          throw await problemWith(response, 'That picture could not be saved. Try another.');
        const { id, isTall } = (await response.json()) as { id: string; isTall: boolean };
        onSaved(id);
        onChange((now) => [...now, { id, isTall, caption: '' }].slice(0, MAX_PICTURES));
      }
      if (files.length > room) setError(`A story has room for ${MAX_PICTURES} pictures.`);
    });
  const remove = (id: string) =>
    run(async () => {
      const response = await fetch(`${OWN_PICTURES}${id}`, { method: 'DELETE' });
      if (!response.ok)
        throw await problemWith(response, 'That picture could not be removed. Try again.');
      onChange((now) => now.filter((picture) => picture.id !== id));
      onGone(id);
    });

  return (
    <section aria-busy={isBusy}>
      <h3>Pictures</h3>
      <input
        ref={input}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        className="visually-hidden"
        tabIndex={-1}
        aria-label="Pictures for this story"
        data-testid="story-picture-file"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = '';
          if (files.length > 0) void add(files);
        }}
      />
      {pictures.length > 0 ? (
        <ul className={own.pictures}>
          {pictures.map((picture, at) => (
            <li key={picture.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- the person's own, from our route */}
              <img src={urls[picture.id]} alt={picture.caption} />
              <Field
                label={`What picture ${at + 1} shows`}
                hideLabel
                name={`caption-${at}`}
                maxLength={SHOWCASE_LIMITS.caption}
                value={picture.caption}
                placeholder="What it shows"
                onChange={(event) => {
                  const caption = event.target.value;
                  onChange((now) =>
                    now.map((each) => (each.id === picture.id ? { ...each, caption } : each)),
                  );
                }}
              />
              <div>
                {at === 0 ? (
                  <span className={styles.small}>Cover</span>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      onChange((now) => [picture, ...now.filter((each) => each.id !== picture.id)])
                    }
                  >
                    Make cover
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={isBusy}
                  aria-label={`Remove picture ${at + 1}`}
                  onClick={() => void remove(picture.id)}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.small}>
          A photo, a screen, a drawing on paper. Only what you may show.
        </p>
      )}
      {pictures.length < MAX_PICTURES ? (
        <Button size="sm" busy={isBusy} onClick={() => input.current?.click()}>
          <Icon name="upload" size="sm" />
          Add pictures
        </Button>
      ) : null}
      {error ? (
        <p role="alert" className={own.wrong}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
