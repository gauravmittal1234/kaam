'use client';

import { useEffect } from 'react';

/** What a control is known by, so its replacement can be found after the screen is read again. */
function sameControl(lost: HTMLElement, within: Element): HTMLElement | null {
  const name = lost.getAttribute('name');
  const label = lost.getAttribute('aria-label');
  const selector = lost.id
    ? `#${CSS.escape(lost.id)}`
    : name
      ? `${lost.localName}[name="${CSS.escape(name)}"]`
      : label
        ? `${lost.localName}[aria-label="${CSS.escape(label)}"]`
        : null;
  const found = selector ? within.querySelectorAll<HTMLElement>(selector) : [];
  return found.length === 1 ? (found[0] ?? null) : null;
}

/**
 * When what a person just used leaves the screen (a form that closed, a row that moved),
 * the browser drops the keyboard back to the top of the page. This puts it on the same
 * control if it was made anew, else on the nearest part of the screen that is still there,
 * so the next Tab goes on from where they were.
 */
export function FocusKeeper() {
  useEffect(() => {
    let last: { element: HTMLElement; parents: Element[] } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const remember = (event: FocusEvent) => {
      const element = event.target;
      if (!(element instanceof HTMLElement) || element === document.body) return;
      const parents: Element[] = [];
      for (let at = element.parentElement; at && at !== document.body; at = at.parentElement) {
        parents.push(at);
      }
      last = { element, parents };
    };
    // Somebody who clicks on empty space let go on purpose: nothing is given back to them.
    const letGo = (event: FocusEvent) => {
      if (event.relatedTarget) return;
      setTimeout(() => {
        if (last?.element === event.target && last?.element.isConnected) last = null;
      }, 0);
    };
    const giveBack = () => {
      if (!last || last.element.isConnected) return;
      const { element, parents } = last;
      last = null;
      if (document.activeElement && document.activeElement !== document.body) return;
      const home = parents.find((parent) => parent.isConnected);
      if (!(home instanceof HTMLElement)) return;
      const again = sameControl(element, home);
      if (again) {
        again.focus({ preventScroll: true });
        return;
      }
      if (!home.hasAttribute('tabindex')) home.tabIndex = -1;
      home.focus({ preventScroll: true });
    };
    const observer = new MutationObserver(() => {
      if (!last || last.element.isConnected) return;
      clearTimeout(timer);
      // After whatever the screen itself wants to focus.
      timer = setTimeout(giveBack, 30);
    });

    document.addEventListener('focusin', remember);
    document.addEventListener('focusout', letGo);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      document.removeEventListener('focusin', remember);
      document.removeEventListener('focusout', letGo);
      observer.disconnect();
      clearTimeout(timer);
    };
  }, []);
  return null;
}
