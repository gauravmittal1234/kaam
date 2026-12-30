import type { ComponentType, ReactNode } from 'react';
import type { ResumeDocument } from '../types';
import type { WebDesign, WebLook } from './designs';
import { Brief } from './Brief';
import { Career } from './Career';
import { Cases } from './Cases';
import { Document } from './Document';
import { FootBar, LensBar, type DesignProps } from './parts';
import { Profile } from './Profile';
import { readDocument, type WebArt } from './read';

const DRAWN: Record<WebDesign, ComponentType<DesignProps>> = {
  profile: Profile,
  career: Career,
  cases: Cases,
  brief: Brief,
  document: Document,
};

/**
 * A resume as a page on the web, in one of its designs. No state and plain class names: the public
 * page is made of this alone, and the editor shows the very same thing. `enhance.js` makes it move.
 */
export function WebResume({
  document,
  look,
  downloadHref = null,
  isPage = false,
  foot = null,
  today,
  art,
}: {
  document: ResumeDocument;
  look: WebLook;
  downloadHref?: string | null;
  isPage?: boolean;
  foot?: ReactNode;
  today?: Date;
  /** Their photo and the logos of their companies, by address. */
  art?: WebArt;
}) {
  const Design = DRAWN[look.design];
  const doc = readDocument(document, today, art);
  // A very long word in the name takes smaller letters, so that it is never cut in two.
  const script = `${doc.isOtherScript ? ' wr-other' : ''}${doc.longest > 16 ? ' wr-word' : ''}`;
  return (
    <div
      className={`wr wr-${look.design} wr-${look.design}-${look.palette} wr-name-${doc.size}${script}`}
    >
      <Design
        doc={doc}
        level={isPage ? 1 : 2}
        isPage={isPage}
        downloadHref={downloadHref}
        foot={foot ? <div className="wr-foot">{foot}</div> : null}
      />
      <LensBar doc={doc} />
      <FootBar doc={doc} downloadHref={downloadHref} />
    </div>
  );
}
