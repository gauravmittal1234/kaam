'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Button, Icon } from '@/components/ui';
import styles from './web-editor.module.css';

const PHOTO = '/api/resume/photo/web';
const MAX_ZOOM = 4;

interface Picked {
  file: File;
  url: string;
  width: number;
  height: number;
}
/** The middle of the square, as shares of the picture, and how near it is. */
interface View {
  x: number;
  y: number;
  zoom: number;
}
const START: View = { x: 0.5, y: 0.5, zoom: 1 };

/** The square as shares of the picture. It never leaves the picture. */
function squareOf({ width, height }: Picked, { x, y, zoom }: View) {
  const size = 1 / zoom;
  const side = size * Math.min(width, height);
  const within = (middle: number, whole: number) =>
    Math.min(Math.max(0, middle - side / whole / 2), 1 - side / whole);
  return { x: within(x, width), y: within(y, height), size, side };
}

/**
 * The person's photo on their page: pick a picture, move the square to the face, save. The picture
 * is cut on the server, and only the square is kept.
 */
export function WebPhoto({
  photo,
  isOn,
  onSaved,
  onRemoved,
  onTurn,
}: {
  photo: string | null;
  isOn: boolean;
  onSaved: (url: string) => void;
  onRemoved: () => void;
  onTurn: (isOn: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const url = picked?.url;
  useEffect(() => (url ? () => URL.revokeObjectURL(url) : undefined), [url]);

  async function open(file: File) {
    setError(null);
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
      setPicked({ file, url, width: image.naturalWidth, height: image.naturalHeight });
    } catch {
      URL.revokeObjectURL(url);
      setError('That picture could not be opened. Choose a JPEG, PNG or WebP.');
    }
  }
  async function send(view: View | null) {
    setIsBusy(true);
    setError(null);
    try {
      let body: FormData | null = null;
      if (view && picked) {
        const { x, y, size } = squareOf(picked, view);
        body = new FormData();
        body.set('photo', picked.file);
        for (const [key, value] of Object.entries({ x, y, size })) body.set(key, String(value));
      }
      const response = await fetch(PHOTO, body ? { method: 'POST', body } : { method: 'DELETE' });
      if (!response.ok) {
        const answer = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(answer?.error ?? 'That picture could not be saved. Try another.');
      }
      setPicked(null);
      if (body) onSaved(`${PHOTO}?v=${Date.now()}`);
      else onRemoved();
    } catch (problem) {
      setError(
        problem instanceof TypeError
          ? 'Not saved. Check your connection.'
          : String((problem as Error).message),
      );
    }
    setIsBusy(false);
  }

  return (
    <section className={styles.photo} aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>Your photo</h3>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="visually-hidden"
        tabIndex={-1}
        aria-label="Photo for your page"
        data-testid="web-photo-file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void open(file);
        }}
      />
      {picked ? (
        <Cropper
          key={picked.url}
          picked={picked}
          isBusy={isBusy}
          onSave={(view) => void send(view)}
          onCancel={() => setPicked(null)}
        />
      ) : (
        <>
          {photo ? (
            <label className={styles.line}>
              <input
                type="checkbox"
                checked={isOn}
                onChange={(event) => onTurn(event.target.checked)}
              />
              {/* eslint-disable-next-line @next/next/no-img-element -- the person's own, from our route */}
              <img className={styles.face} src={photo} alt="" width={40} height={40} />
              <span className={styles.lineText}>
                <b>Show it on my page</b>
                <small>{isOn ? 'On, once you publish.' : 'Off. Your initials stand there.'}</small>
              </span>
              <i aria-hidden="true" />
            </label>
          ) : (
            <p className={styles.small}>
              A face is remembered. Without one, your initials stand there.
            </p>
          )}
          <div className={styles.photoActions}>
            <Button size="sm" disabled={isBusy} onClick={() => input.current?.click()}>
              <Icon name="upload" size="sm" />
              {photo ? 'Change' : 'Add a photo'}
            </Button>
            {photo ? (
              <Button size="sm" variant="ghost" busy={isBusy} onClick={() => void send(null)}>
                Remove everywhere
              </Button>
            ) : null}
          </div>
        </>
      )}
      {error ? (
        <p role="alert" className={styles.wrong}>
          {error}
        </p>
      ) : null}
    </section>
  );
}

const STEPS: Record<string, [x: number, y: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function Cropper({
  picked,
  isBusy,
  onSave,
  onCancel,
}: {
  picked: Picked;
  isBusy: boolean;
  onSave: (view: View) => void;
  onCancel: () => void;
}) {
  const [view, setView] = useState(START);
  const frame = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => frame.current?.focus(), []);
  // Set here: the page allows no `style` attribute.
  useEffect(() => {
    if (!image.current) return;
    const { x, y, side } = squareOf(picked, view);
    const { style } = image.current;
    style.width = `${(picked.width / side) * 100}%`;
    style.height = `${(picked.height / side) * 100}%`;
    style.left = `${((-x * picked.width) / side) * 100}%`;
    style.top = `${((-y * picked.height) / side) * 100}%`;
  }, [picked, view]);

  /** Moved by shares of the frame. It goes on from where the square is, not from outside. */
  const move = (dx: number, dy: number) =>
    setView((now) => {
      const { x, y, side } = squareOf(picked, now);
      return {
        ...now,
        x: x + ((0.5 + dx) * side) / picked.width,
        y: y + ((0.5 + dy) * side) / picked.height,
      };
    });
  const onKeyDown = (event: KeyboardEvent) => {
    const step = STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    move(step[0] * 0.04, step[1] * 0.04);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!from.current) return;
    const width = event.currentTarget.clientWidth;
    move((from.current.x - event.clientX) / width, (from.current.y - event.clientY) / width);
    from.current = { x: event.clientX, y: event.clientY };
  };
  return (
    <div className={styles.cropper}>
      <div
        ref={frame}
        className={styles.frame}
        role="group"
        tabIndex={0}
        aria-label="Move the picture with the arrow keys, or drag it"
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          from.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={onPointerMove}
        onPointerUp={() => (from.current = null)}
        onPointerCancel={() => (from.current = null)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a file on their own machine */}
        <img ref={image} src={picked.url} alt="" draggable={false} />
      </div>
      <label className={styles.zoom}>
        <span>Nearer</span>
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.02}
          value={view.zoom}
          onChange={(event) => setView((now) => ({ ...now, zoom: Number(event.target.value) }))}
        />
      </label>
      <p className={styles.small}>Drag it until your face is in the middle.</p>
      <div className={styles.photoActions}>
        <Button size="sm" busy={isBusy} onClick={() => onSave(view)}>
          Use this photo
        </Button>
        <Button size="sm" variant="ghost" disabled={isBusy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
