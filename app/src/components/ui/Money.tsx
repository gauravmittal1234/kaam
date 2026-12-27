import { writeMoney, type MoneyRange } from '@/lib/rupees';

/** An amount or a range, in lakh. A rounded one gives its exact rupees on hover and when read aloud. */
export function Money(range: MoneyRange) {
  const { text, exact } = writeMoney(range);
  if (!exact) return text;
  return (
    <span title={exact}>
      <span aria-hidden="true">{text}</span>
      <span className="visually-hidden">{exact}</span>
    </span>
  );
}
