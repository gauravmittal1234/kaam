'use client';

import { useCallback, useSyncExternalStore } from 'react';
import styles from './tour.module.css';

let place: HTMLElement | null = null;
const readers = new Set<() => void>();
const subscribe = (reader: () => void) => {
  readers.add(reader);
  return () => readers.delete(reader);
};

/** Where the offer of the tour stands, once the page that keeps a place for it is there. */
export const useTourPlace = () =>
  useSyncExternalStore(
    subscribe,
    () => place,
    () => null,
  );

/** Home keeps this place for the offer of the tour. With nothing to offer it is not there. */
export function TourPlace() {
  const ref = useCallback((element: HTMLDivElement | null) => {
    place = element;
    readers.forEach((read) => read());
  }, []);
  return <div ref={ref} className={styles.spot} />;
}
