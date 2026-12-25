import type {
  LlmAudioRequest,
  LlmPdfRequest,
  LlmPort,
  LlmStructuredRequest,
  LlmTextRequest,
  LlmTranscript,
} from '@/ports/llm';

type Recorded = { kind: 'text' | 'structured' | 'pdf' | 'audio'; prompt?: string };

/**
 * A scripted stand-in for the model. It returns only what a test queued with `script()`
 * and throws otherwise, so nothing invented can reach a screen by accident.
 */
export class FakeLlm implements LlmPort {
  readonly requests: Recorded[] = [];
  private readonly queue: unknown[] = [];

  script(...responses: unknown[]): void {
    this.queue.push(...responses);
  }

  async generateText(request: LlmTextRequest): Promise<string> {
    this.requests.push({ kind: 'text', prompt: request.prompt });
    return String(this.next());
  }

  async generateStructured<T>(request: LlmStructuredRequest<T>): Promise<T> {
    this.requests.push({ kind: 'structured', prompt: request.prompt });
    return request.schema.parse(this.next());
  }

  async readPdf<T>(request: LlmPdfRequest<T>): Promise<T> {
    this.requests.push({ kind: 'pdf', prompt: request.prompt });
    return request.schema.parse(this.next());
  }

  async transcribeAudio(_request: LlmAudioRequest): Promise<LlmTranscript> {
    this.requests.push({ kind: 'audio' });
    return this.next() as LlmTranscript;
  }

  private next(): unknown {
    if (this.queue.length === 0) {
      throw new Error('FakeLlm: nothing scripted. No AI provider is configured for this call.');
    }
    return this.queue.shift();
  }
}
