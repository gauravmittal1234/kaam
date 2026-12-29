import type { ComponentType, ReactNode } from 'react';
import type { ResumeDocument } from '../types';
import type { WebDesign, WebLook } from './designs';
import { Bento } from './Bento';
import { Docs } from './Docs';
import { Feature } from './Feature';
import { Index } from './Index';
import { Kite } from './Kite';
import { Launch } from './Launch';
import { Numbers } from './Numbers';
import type { DesignProps } from './parts';
import { Quiet } from './Quiet';
import { Studio } from './Studio';
import { Timeline } from './Timeline';
import { readDocument, type Pull } from './read';

const DRAWN: Record<WebDesign, { Design: ComponentType<DesignProps>; pull: Pull }> = {
  feature: { Design: Feature, pull: 'each' },
  launch: { Design: Launch, pull: 'top' },
  index: { Design: Index, pull: 'each' },
  timeline: { Design: Timeline, pull: 'each' },
  studio: { Design: Studio, pull: 'each' },
  docs: { Design: Docs, pull: 'none' },
  bento: { Design: Bento, pull: 'top' },
  quiet: { Design: Quiet, pull: 'none' },
  kite: { Design: Kite, pull: 'each' },
  numbers: { Design: Numbers, pull: 'none' },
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
