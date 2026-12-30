'use client';

import { createContext, memo, useContext, useEffect, useRef, type HTMLAttributes } from 'react';
import type { ResumeDocument } from '../types';
import type { WebLook } from '../web-resume/designs';
import { enhance } from '../web-resume/enhance.js';
import type { WebArt } from '../web-resume/read';
import { WebResume } from '../web-resume/WebResume';
import '../web-resume/creative.css';
import '../web-resume/data.css';
import '../web-resume/professional.css';
import '../web-resume/base.css';
import { showLine, tour } from './tour';
import styles from './web-editor.module.css';

/** Their photo and the logos of their companies: the same on every screen of the editor. */
export const PageArt = createContext<WebArt>({});

/**
 * A screen with the page on it, made smaller to fit. The page itself is as wide as on a real
 * laptop or phone, and scrolls and moves inside that, so what is seen is the page and not a
 * drawing of it.
 */
export function PageScreen({
  document,
  look,
  on,
  isPlaying = false,
  onPlayed,
  story = null,
  typed = '',
  ...region
}: {
  document: ResumeDocument;
  look: WebLook;
  on: 'laptop' | 'phone' | 'card';
  /** The page is scrolled through from top to end, once. */
  isPlaying?: boolean;
  onPlayed?: () => void;
  /** The story that lies open over the page, while its owner writes it. */
  story?: string | null;
  /** A line just typed: a moment after the last letter the page moves to where it stands. */
  typed?: string;
} & Pick<HTMLAttributes<HTMLDivElement>, 'role' | 'aria-label' | 'tabIndex'> & {
    'data-testid'?: string;
  }) {
  const art = useContext(PageArt);
  const screen = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  // How far the open story was read: with new words in it, it is drawn anew.
  const read = useRef<{ name?: string; top?: number }>({});
  const played = useRef(onPlayed);
  useEffect(() => {
    played.current = onPlayed;
  });
  useEffect(() => {
    const box = screen.current;
    const sheet = page.current;
    if (!box || !sheet) return;
    const fit = () => {
      // Hidden at this width: nothing to measure.
      if (box.clientWidth === 0) return;
      const scale = box.clientWidth / sheet.offsetWidth;
      box.style.setProperty('--fit', String(scale));
      box.style.setProperty('--seen', `${Math.round(box.clientHeight / scale)}px`);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    return () => watch.disconnect();
  }, [on]);
  // Another design is read from its top.
  useEffect(() => {
    page.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, [look.design]);

  // The page's own script runs, as it does for a visitor. It holds on to the parts it was started with, so new words or a new look start anew.
  const drawn = `${look.design}.${look.palette}.${on}.${JSON.stringify(document)}.${art.photo ?? ''}.${Object.keys(art.pictures ?? {}).join()}`;
  useEffect(() => {
    const root = page.current?.firstElementChild;
    if (!root) return;
    return enhance(root, { scroller: page.current, story, read: read.current });
  }, [drawn, story]);
  const shown = useRef(typed);
  useEffect(() => {
    if (shown.current === typed) return;
    const timer = setTimeout(() => {
      shown.current = typed;
      if (page.current && typed.trim()) showLine(page.current, typed);
    }, 600);
    return () => clearTimeout(timer);
  }, [typed]);
  useEffect(() => {
    if (!isPlaying || !page.current) return;
    return tour(page.current, () => played.current?.());
  }, [isPlaying, look.design]);

  return (
    <div ref={screen} className={styles.screen} data-on={on}>
      <div ref={page} className={styles.page} {...region}>
        <Page key={drawn} document={document} look={look} art={art} />
      </div>
    </div>
  );
}

/** Several of these stand side by side: each is drawn again only when what it shows changes. */
const Page = memo(function Page({
  document,
  look,
  art,
}: {
  document: ResumeDocument;
  look: WebLook;
  art: WebArt;
}) {
  return (
    <WebResume document={document} look={look} art={art} foot={<span>Made with Rolish</span>} />
  );
});
