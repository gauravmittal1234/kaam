/**
 * Writes the classes a resume is drawn with on screen, one for each measure in
 * `src/modules/resumes/layout/scale.ts`. Run after changing that file:
 *   npx tsx scripts/resume-layout-css.ts
 * A test fails while the two do not match.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { layoutCss } from '../src/modules/resumes/layout/css';

writeFileSync(join(import.meta.dirname, '../src/modules/resumes/layout/layout.css'), layoutCss());
