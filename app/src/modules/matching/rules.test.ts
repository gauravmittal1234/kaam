import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { RULE_FILES, scoringRules } from './rules';

it('knows every file that a score is worked out in', () => {
  const src = path.resolve(process.cwd(), 'src');
  const found = new Set<string>();
  const follow = (file: string) => {
    if (found.has(file)) return;
    found.add(file);
    const text = readFileSync(path.join(src, file), 'utf8');
    for (const [, name = ''] of text.matchAll(
      /^(?:import|export|\}) (?!type\b)[^;]*?from '([^']+)';/gm,
    )) {
      const next = name.startsWith('@/lib/')
        ? `${name.slice(2)}.ts`
        : name.startsWith('./')
          ? path.join(path.dirname(file), `${name}.ts`)
          : null;
      if (next && existsSync(path.join(src, next))) follow(next);
    }
  };
  follow('modules/matching/score.ts');
  follow('lib/work-years.ts');
  expect([...found].filter((file) => !RULE_FILES.includes(file))).toEqual([]);
  expect(found.size).toBeGreaterThan(6);
  expect(scoringRules()).toMatch(/^[0-9a-f]{64}$/);
});
