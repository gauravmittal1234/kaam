import { isExampleName } from '@/lib/shown-name';
import { Badge } from './Badge';

/** One small word where a sample company is introduced. Nothing for a real one. */
export function ExampleTag({ of }: { of: string }) {
  return isExampleName(of) ? <Badge>Example</Badge> : null;
}
