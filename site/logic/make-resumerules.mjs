// Writes resumerules.mjs: the rules of the resume review in the app (app/src/modules/resumes/review), the
// ones that read a single line, packed for a page. They are plain code with no AI and nothing to fetch.
// The site is built without the app's packages, so the result is kept in git. Do not edit it by hand.
//
// To make it again after the rules change, from the root of the repository:
//   npm ci --prefix app && node site/logic/make-resumerules.mjs
// or, with the app somewhere else:  node site/logic/make-resumerules.mjs /path/to/app
// Then:  node --test site/logic/missing.test.mjs
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = resolve(process.argv[2] ?? fileURLToPath(new URL('../../app', import.meta.url)));
const from = join(app, 'src/modules/resumes');
if (!existsSync(join(from, 'review/measures.ts'))) throw new Error(`The review rules are not in ${from}`);
const { buildSync } = createRequire(join(app, 'package.json'))('esbuild');
const entry = `
export { hasFigure } from './figures';
export { missingBase, missingNumber, withoutNumber } from './review/measures';
export { firstPerson, passive, weakOpening } from './review/openings';
export { openingVerb } from './review/verbs';
export { declaration, isOnlyClaims, personal } from './review/words';
export { familyOf } from './review/family';`;
const { outputFiles } = buildSync({
  stdin: { contents: entry, resolveDir: from, loader: 'ts' },
  // The oldest browsers cannot read some patterns. With this target they fail when run, where we can catch it.
  bundle: true, write: false, minify: true, charset: 'utf8', format: 'iife', globalName: 'rules', target: 'safari15',
  tsconfigRaw: '{}', logLevel: 'error',
});
let commit = '';
try { commit = execFileSync('git', ['-C', app, 'log', '-1', '--format=%h', '--', 'src/modules/resumes/review', 'src/modules/resumes/figures.ts'], { encoding: 'utf8' }).trim(); } catch { /* not a git folder */ }
writeFileSync(new URL('resumerules.mjs', import.meta.url), `// GENERATED, do not edit. The line rules of app/src/modules/resumes/review${commit ? `, as of commit ${commit}` : ''}.
// How to make it again: the top of make-resumerules.mjs. It is null in a browser too old for the rules.
export const resumeRules = (() => { try { ${outputFiles[0].text.trim()} return rules; } catch { return null; } })();
`);
