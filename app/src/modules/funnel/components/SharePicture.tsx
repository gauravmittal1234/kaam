'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, Icon } from '@/components/ui';
import { drawPicture, PICTURE_SIZE, pictureWords } from '../picture';
import type { Counts } from '../targets';
import styles from './picture.module.css';

const FILE = 'my-job-search.png';

/**
 * A picture of the person's own funnel, drawn in their browser and saved or shared by them.
 * Nothing is uploaded, and Rolish keeps no copy.
 */
export function SharePicture({
  counts,
  streak,
  today,
  name,
}: {
  counts: Counts;
  streak: number;
  today: string;
  name: string | null;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [withName, setWithName] = useState(false);
  const [note, setNote] = useState('');
  const facts = { counts, streak, today, name: withName ? name : null };
  const { alt } = pictureWords(facts);

  useEffect(() => {
    if (!isOpen) return;
    let isGone = false;
    const family = getComputedStyle(document.body).fontFamily;
    const draw = () => {
      const ctx = canvas.current?.getContext('2d');
      if (ctx && !isGone) {
        drawPicture(ctx, { counts, streak, today, name: withName ? name : null }, family);
      }
    };
    draw();
    // Again once the weights it uses are here: a canvas does not wait for a typeface.
    void Promise.all(
      [500, 700].map((weight) => document.fonts.load(`${weight} 40px ${family}`)),
    ).then(draw, () => undefined);
    return () => {
      isGone = true;
    };
  }, [isOpen, withName, counts, streak, today, name]);

  if (counts.applied === 0) return null;

  const toFile = () =>
    new Promise<File | null>((resolve) => {
      if (!canvas.current) resolve(null);
      else {
        canvas.current.toBlob(
          (blob) => resolve(blob ? new File([blob], FILE, { type: 'image/png' }) : null),
          'image/png',
        );
      }
    });
  const save = async () => {
    const file = await toFile();
    if (!file) {
      setNote('The picture could not be made. Try again.');
      return;
    }
    const address = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = address;
    link.download = FILE;
    link.click();
    setTimeout(() => URL.revokeObjectURL(address), 10_000);
    setNote('Saved to your downloads.');
  };
  const share = async () => {
    const file = await toFile();
    if (!file) {
      setNote('The picture could not be made. Try again.');
      return;
    }
    if (!navigator.canShare?.({ files: [file] })) {
      await save();
      return;
    }
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      // Closing the phone's own sheet is an answer, not a fault.
      if ((error as Error).name !== 'AbortError') setNote('That did not open. Save it instead.');
    }
  };
  const canShare = isOpen && typeof navigator !== 'undefined' && 'share' in navigator;

  return (
    <>
      <Button
        aria-haspopup="dialog"
        onClick={() => {
          setNote('');
          setOpen(true);
        }}
      >
        <Icon name="download" size="sm" />
        Make a picture
      </Button>
      <Dialog
        title="Your search in one picture"
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        actions={
          <>
            {canShare ? (
              <Button variant="primary" onClick={share}>
                Share
              </Button>
            ) : null}
            <Button variant={canShare ? 'outline' : 'primary'} onClick={save}>
              <Icon name="download" size="sm" />
              Save picture
            </Button>
          </>
        }
      >
        <div className={styles.sheet}>
          <canvas
            ref={canvas}
            width={PICTURE_SIZE.width}
            height={PICTURE_SIZE.height}
            role="img"
            aria-label={alt}
            data-testid="search-picture"
          />
          {name ? (
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={withName}
                onChange={(event) => setWithName(event.target.checked)}
              />
              <span>Put my name on it</span>
            </label>
          ) : null}
          <p className={styles.small}>
            <Icon name="lock" size="sm" />
            No companies and no pay. It is made on your device, and only you can share it.
          </p>
          <p role="status" className={styles.small} hidden={!note}>
            {note}
          </p>
        </div>
      </Dialog>
    </>
  );
}
