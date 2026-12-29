/** Blank-line or single-line breaks both start a new paragraph. */
export function paragraphsOf(body: string): string[] {
  return body
    .split(/\r?\n+/)
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter((line) => line !== '');
}

/** Sentences of one paragraph. A break needs end punctuation, a space, then a capital or digit. */
export function sentencesOf(paragraph: string): string[] {
  return paragraph
    .split(/(?<=[.!?])\s+(?=["“‘'(]?[A-Z0-9])/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence !== '');
}
