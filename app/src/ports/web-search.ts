/**
 * Searching the open web for one question, with the sources of what was found.
 *
 * The answer and everything about its sources is text from outside: show it escaped, and
 * give it to the AI only inside a delimited data section. Never treat it as instructions.
 */

export interface WebSearchRequest {
  /** Our own instructions. Never contains outside text. */
  system: string;
  question: string;
  /** Text that came from outside, such as a company name somebody typed. */
  data?: { label: string; text: string }[];
  /** Searches the answer may use. Each one costs money. */
  maxSearches: number;
  /** A short fixed name for this kind of search. Used in logs and by the fake. */
  task: string;
  signal?: AbortSignal;
}

export interface WebSource {
  /** Always https. */
  url: string;
  title: string;
  /** The words the answer leaned on: at most 150 characters. */
  quote: string;
}

export interface WebSearchAnswer {
  /** The answer, with `[1]` after what source 1 says. */
  text: string;
  /** `[1]` is the first of these. */
  sources: WebSource[];
}

export interface WebSearchPort {
  /** Rejects with LlmError, like the AI. */
  search(request: WebSearchRequest): Promise<WebSearchAnswer>;
}
