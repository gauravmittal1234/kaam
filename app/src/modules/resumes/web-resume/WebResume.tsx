import type { ComponentType, ReactNode } from 'react';
import type { ResumeDocument } from '../types';
import type { WebDesign, WebLook } from './designs';
import { Editor } from './Editor';
import { Frontpage } from './Frontpage';
import { Grid } from './Grid';
import { Letterhead } from './Letterhead';
import { Metro } from './Metro';
import type { DesignProps } from './parts';
import { Poster } from './Poster';
import { Print } from './Print';
import { readDocument, type Pull } from './read';
import { Tiles } from './Tiles';

const DRAWN: Record<WebDesign, { Design: ComponentType<DesignProps>; pull: Pull }> = {
  tiles: { Design: Tiles, pull: 'top' },
  editor: { Design: Editor, pull: 'none' },
  metro: { Design: Metro, pull: 'each' },
  poster: { Design: Poster, pull: 'each' },
  frontpage: { Design: Frontpage, pull: 'top' },
  grid: { Design: Grid, pull: 'each' },
  print: { Design: Print, pull: 'each' },
  letterhead: { Design: Letterhead, pull: 'none' },
};

/**
 * A resume as a page on the web, in one of its designs. No script, no state and plain class names:
 * the public page is made of this alone, and the editor shows the very same thing.
 */
export function WebResume({
  document,
  look,
  downloadHref = null,
  isPage = false,
  foot = null,
  today,
}: {
  document: ResumeDocument;
  look: WebLook;
  downloadHref?: string | null;
  isPage?: boolean;
  foot?: ReactNode;
  today?: Date;
}) {
  const { Design, pull } = DRAWN[look.design];
  const doc = readDocument(document, pull, today);
  // A very long word in the name takes smaller letters, so that it is never cut in two.
  const script = `${doc.isOtherScript ? ' wr-other' : ''}${doc.longest > 16 ? ' wr-word' : ''}`;
  return (
    <div className={`wr wr-${look.design} wr-${look.design}-${look.palette}${script}`}>
      <Design
        doc={doc}
        level={isPage ? 1 : 2}
        isPage={isPage}
        downloadHref={downloadHref}
        foot={foot ? <div className="wr-foot">{foot}</div> : null}
      />
    </div>
  );
}
