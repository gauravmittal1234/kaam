'use client';

import { memo, useEffect, useRef, type HTMLAttributes } from 'react';
import type { ResumeDocument } from '../types';
import type { WebLook } from '../web-resume/designs';
import { WebResume } from '../web-resume/WebResume';
import '../web-resume/base.css';
import '../web-resume/editor.css';
import '../web-resume/frontpage.css';
import '../web-resume/grid.css';
import '../web-resume/letterhead.css';
import '../web-resume/metro.css';
import '../web-resume/poster.css';
import '../web-resume/print.css';
import '../web-resume/tiles.css';
import styles from './web-editor.module.css';

/**
 * A screen with the page on it, made smaller to fit. The page itself is as wide as on a real
 * laptop or phone, and scrolls inside that, so what is seen is the page and not a drawing of it.
 */
export function PageScreen({
  document,
  look,
  on,
  ...scroller
}: {
  document: ResumeDocument;
  look: WebLook;
  on: 'laptop' | 'phone' | 'card';
} & Pick<HTMLAttributes<HTMLDivElement>, 'role' | 'aria-label' | 'tabIndex'> & {
    'data-testid'?: string;
  }) {
  const screen = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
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
  return (
    <div ref={screen} className={styles.screen} data-on={on}>
      <div ref={page} className={styles.page} {...scroller}>
        <Page document={document} look={look} />
      </div>
    </div>
  );
}

/** Eight of these stand side by side: each is drawn again only when what it shows changes. */
const Page = memo(function Page({ document, look }: { document: ResumeDocument; look: WebLook }) {
  return <WebResume document={document} look={look} foot={<span>Made with Rolish</span>} />;
});
