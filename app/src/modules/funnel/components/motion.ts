'use client';

import { useEffect, useRef, useState } from 'react';

const DURATION_MS = 300;

const prefersStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Numbers that glide to their new values. At once for people who asked for less motion. */
export function useTween(to: number[]): number[] {
  const [shown, setShown] = useState(to);
  const from = useRef(to);
  useEffect(() => {
    const start = from.current;
    if (start.every((value, index) => value === to[index])) return;
    let frame = 0;
    const began = performance.now();
    const duration = prefersStill() ? 0 : DURATION_MS;
    const step = (now: number) => {
      const part = duration === 0 ? 1 : Math.min(1, Math.max(0, (now - began) / duration));
      const eased = 1 - (1 - part) ** 3;
      const values = to.map((value, index) => {
        const first = start[index] ?? value;
        return part === 1 ? value : first + (value - first) * eased;
      });
      from.current = values;
      setShown(values);
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [to]);
  return shown;
}

/**
 * The first time a thing is seen it fills up. In view at once: the style sheet plays it
 * straight away. Further down: it waits, empty, until it is scrolled to.
 */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [phase, setPhase] = useState<'play' | 'wait'>('play');
  useEffect(() => {
    const element = ref.current;
    if (!element || prefersStill()) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setPhase('play');
          observer.disconnect();
        } else {
          setPhase('wait');
        }
      },
      { threshold: 0.35 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, phase };
}
