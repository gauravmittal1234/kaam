'use client';

import { useEffect, useState } from 'react';

/** The parts of a study, with the one being read marked as the page moves. */
export function Contents({ entries }: { entries: { id: string; name: string }[] }) {
  const [now, setNow] = useState<string | null>(null);
  const ids = entries.map((entry) => entry.id).join(' ');
  useEffect(() => {
    // The band a third of the way down the window: what stands in it is what is being read.
    const observer = new IntersectionObserver(
      (seen) => {
        const there = seen.filter((entry) => entry.isIntersecting).at(-1);
        if (there) setNow(there.target.id);
      },
      { rootMargin: '-25% 0px -70% 0px' },
    );
    for (const id of ids.split(' ')) {
      const part = document.getElementById(id);
      if (part) observer.observe(part);
    }
    return () => observer.disconnect();
  }, [ids]);
  return (
    <ol>
      {entries.map((entry) => (
        <li key={entry.id}>
          <a href={`#${entry.id}`} aria-current={now === entry.id ? 'location' : undefined}>
            {entry.name}
          </a>
        </li>
      ))}
    </ol>
  );
}
