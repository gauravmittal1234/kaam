import type { IconName } from '@/components/ui';

export interface Place {
  href: string;
  label: string;
  icon: IconName;
}

/** Pages with a word that starts with what was typed, in their own order. All of them for nothing. */
export function findPlaces(places: Place[], typed: string): Place[] {
  const wanted = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return places.filter(({ label }) => {
    const words = label.toLowerCase().split(/\s+/);
    return wanted.every((part) => words.some((word) => word.startsWith(part)));
  });
}
