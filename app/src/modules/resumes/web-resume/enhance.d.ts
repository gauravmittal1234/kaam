/** Starts what moves on the page under `root`. Call what it gives back to stop all of it. */
export function enhance(
  root: Element,
  options?: {
    scroller?: HTMLElement | null;
    /** A story that lies open from the start, by its name on the page. */
    story?: string | null;
    /** Kept by the caller: how far that story was read. */
    read?: { name?: string; top?: number };
  },
): () => void;
