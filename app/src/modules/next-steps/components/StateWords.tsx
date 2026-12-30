import { Said } from '@/components/ui';

/** The state of a draft, as a step says it. A phone shows "Apply", and where is on the pitch. */
export function StateWords({ text }: { text: string }) {
  const [, short, rest] = /^(Apply)( on their page)$/.exec(text) ?? [];
  if (!short) return text;
  return (
    <>
      {short}
      <Said>{rest}</Said>
    </>
  );
}
