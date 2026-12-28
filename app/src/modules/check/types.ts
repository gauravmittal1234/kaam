/** What /check answers. Safe in client components. */

/**
 * stop: it asks for money or papers. care: something to look into first. found: a fact that
 * agrees with what a company publishes. unknown: we could not tell.
 */
export type Tone = 'stop' | 'care' | 'found' | 'unknown';

export interface Finding {
  tone: Tone;
  title: string;
  text: string;
  /** Words of the pasted text, as they reached us: contacts already hidden. */
  quote?: string;
  facts?: { label: string; value: string }[];
  /** Where this comes from, in words. */
  source: string;
  /** Only to a job board we read or a known company's website, never to a pasted link. */
  link?: { href: string; label: string };
}

export interface CheckResult {
  tone: Tone;
  title: string;
  text: string;
  findings: Finding[];
}
