'use client';

import { useEffect } from 'react';

/** On paper nothing can be opened, so everything folded away is opened for printing. */
export function PrintAll() {
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      opened = [...document.querySelectorAll<HTMLDetailsElement>('main details:not([open])')];
      for (const item of opened) item.open = true;
    };
    const after = () => {
      for (const item of opened) item.open = false;
      opened = [];
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  return null;
}
