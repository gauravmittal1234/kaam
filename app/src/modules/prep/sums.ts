import { isPercent, sizeOf } from './figures';
import type { Guesstimate } from './types';

/** The arithmetic of a guesstimate, done here so that an estimate always adds up. */

type Input = Guesstimate['inputs'][number];
type Step = Guesstimate['steps'][number];

/**
 * The result of each step, in the step's own unit, or null when the working does not hold
 * together: a step that uses something undefined, a division by zero, a number used twice
 * as a name, or a percentage outside 0 to 100 given as an input.
 */
export function workOut(inputs: Input[], steps: Step[]): number[] | null {
  if (inputs.length < 2 || steps.length === 0) return null;
  // Percentages are held as shares and "₹ crore" in rupees, so that units mix correctly.
  const values = new Map<string, number>();
  for (const input of inputs) {
    if (values.has(input.id) || !Number.isFinite(input.value)) return null;
    if (isPercent(input.unit) && (input.value < 0 || input.value > 100)) return null;
    values.set(
      input.id,
      isPercent(input.unit) ? input.value / 100 : input.value * sizeOf(input.unit),
    );
  }
  const used = new Set<string>();
  const results: number[] = [];
  for (const step of steps) {
    const [left, right] = [values.get(step.left), values.get(step.right)];
    if (left === undefined || right === undefined || values.has(step.id)) return null;
    if (step.operation === 'divide' && right === 0) return null;
    const result =
      step.operation === 'multiply'
        ? left * right
        : step.operation === 'divide'
          ? left / right
          : step.operation === 'add'
            ? left + right
            : left - right;
    if (!Number.isFinite(result)) return null;
    used.add(step.left).add(step.right);
    values.set(step.id, result);
    results.push(isPercent(step.unit) ? result * 100 : result / sizeOf(step.unit));
  }
  // Everything given must matter, and every step must lead to the last one.
  const last = steps.at(-1)?.id;
  const isAllUsed = [...values.keys()].every((id) => id === last || used.has(id));
  return isAllUsed ? results : null;
}

/** A number the way people here say it: 1383000000 is "138.3 crore". */
export function writeAmount(value: number, unit: string): string {
  const size = Math.abs(value);
  const round = (amount: number) =>
    amount.toLocaleString('en-IN', {
      maximumFractionDigits: Math.abs(amount) >= 100 ? 0 : Math.abs(amount) >= 10 ? 1 : 2,
    });
  // Units that already carry a size ("₹ crore", "million users") are left as they are.
  const carriesSize = /crore|lakh|million|billion|thousand|\bcr\b|\bmn\b|\bbn\b/i.test(unit);
  const number =
    carriesSize || size < 1e5
      ? round(value)
      : size >= 1e7
        ? `${round(value / 1e7)} crore`
        : `${round(value / 1e5)} lakh`;
  if (isPercent(unit)) return `${number}%`;
  const money = /^(₹|rs\.?|inr|rupees?)\s*(.*)$/i.exec(unit.trim());
  if (money) return `₹${number}${money[2] ? ` ${money[2]}` : ''}`;
  return unit.trim() ? `${number} ${unit.trim()}` : number;
}
