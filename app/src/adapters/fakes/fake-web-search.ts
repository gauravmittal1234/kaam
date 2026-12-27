import { z } from 'zod';
import { LlmError } from '@/ports/llm';
import type { WebSearchAnswer, WebSearchPort, WebSearchRequest } from '@/ports/web-search';

const answerSchema = z.object({
  text: z.string(),
  sources: z.array(z.object({ url: z.string(), title: z.string(), quote: z.string() })),
});

/** Answers from fixtures keyed by task. Anything else fails, so nothing invented is shown. */
export class FakeWebSearch implements WebSearchPort {
  readonly requests: WebSearchRequest[] = [];
  constructor(private readonly answers: Record<string, unknown> = {}) {}

  async search(request: WebSearchRequest): Promise<WebSearchAnswer> {
    this.requests.push(request);
    const answer = this.answers[request.task];
    if (answer instanceof Error) throw answer;
    const parsed = answerSchema.safeParse(answer);
    if (!parsed.success) {
      throw new LlmError('unavailable', `FakeWebSearch has no answer for "${request.task}".`);
    }
    return parsed.data;
  }
}
