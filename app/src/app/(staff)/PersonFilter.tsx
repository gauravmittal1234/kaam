'use client';

import { useRouter } from 'next/navigation';
import { SelectField } from '@/components/ui';

/** Whose actions to show. Choosing somebody goes there at once. */
export function PersonFilter({
  people,
  current,
  about,
}: {
  people: { id: number; name: string }[];
  current: number | null;
  /** The part of the desk that is chosen, kept. */
  about: string | null;
}) {
  const router = useRouter();
  return (
    <SelectField
      label="Person"
      name="by"
      hideLabel
      value={current ?? ''}
      onChange={(event) => {
        const query = new URLSearchParams();
        if (about) query.set('about', about);
        if (event.target.value) query.set('by', event.target.value);
        router.push(query.size > 0 ? `/staff/log?${query}` : '/staff/log');
      }}
    >
      <option value="">Everybody</option>
      {people.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </SelectField>
  );
}
