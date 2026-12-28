import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { setUpWords } from './SetUpLink';

it('calls the way in by one name on every page of somebody without a profile', () => {
  expect(setUpWords(false)).toBe('Add your resume');
  expect(setUpWords(true)).toBe('Continue setting up');
  const root = path.resolve(process.cwd(), 'src/app/(candidate)');
  const others = (readdirSync(root, { recursive: true }) as string[])
    .filter((file) => file.endsWith('.tsx') && !file.endsWith('SetUpLink.tsx'))
    .filter((file) =>
      /\{?'?\b(Set up your profile|Bring it in|Add your resume first)'?\}?\s*(<\/ButtonLink>|:|\})/.test(
        readFileSync(path.join(root, file), 'utf8'),
      ),
    );
  expect(others).toEqual([]);
});
