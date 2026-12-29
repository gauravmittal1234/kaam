'use client';

import { Item } from './Item';
import { useKept } from './remember';

/** How many of the questions were said aloud. Only this browser knows. */
export function SaidOf({ storeKey }: { storeKey: string }) {
  const [kept] = useKept(storeKey);
  const said = kept?.picked.length ?? 0;
  return (
    <Item isDone={kept !== null && said > 0 && said >= kept.of} title="Questions said aloud">
      {said === 0 ? 'Not yet' : `${said} of ${kept?.of}`}
    </Item>
  );
}
