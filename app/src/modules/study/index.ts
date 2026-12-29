/**
 * The case study as a document: its grammar, what the claims check reads in it, and how it is
 * drafted. Pure: no database, no AI call. Screens and the PDF read it from here too.
 */
export * from './draft';
export * from './grammar';
export { lensOf, LENSES, partName, type LensKey } from './lens';
export { paragraphsOf, sentencesOf } from './sentences';
