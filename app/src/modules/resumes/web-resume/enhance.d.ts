/** Starts what moves on the page under `root`. Call what it gives back to stop all of it. */
export function enhance(root: Element, options?: { scroller?: HTMLElement | null }): () => void;
