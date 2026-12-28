import {
  LlmError,
  type LlmAudioRequest,
  type LlmHeard,
  type LlmPort,
  type LlmRecordingsRequest,
  type LlmTranscript,
  type LlmTextRequest,
} from '@/ports/llm';

/**
 * Switched-off ports. Production never runs a test stand-in: a port with no real
 * adapter chosen is "off", and every call to it fails. The feature that would have
 * used it must check `getConfig().adapters` and say on screen that it is unavailable.
 */

export class PortOffError extends Error {
  constructor(port: string) {
    super(`The ${port} service is switched off in this environment.`);
    this.name = 'PortOffError';
  }
}

/** A stand-in for any port: every method rejects with PortOffError. */
export function offPort<T extends object>(port: string): T {
  return new Proxy({} as T, {
    get: (_target, property) => {
      // Not a promise: `await port` must not call a `then` that throws.
      if (property === 'then' || typeof property === 'symbol') return undefined;
      return async () => {
        throw new PortOffError(port);
      };
    },
  });
}

/** The AI, switched off. Fails the way an AI adapter fails, so callers need no new case. */
export class OffLlm implements LlmPort {
  private refuse(): never {
    throw new LlmError('not_supported', 'The AI is switched off (LLM_ADAPTER=off).');
  }
  async generateText(_request: LlmTextRequest): Promise<string> {
    return this.refuse();
  }
  async generateStructured<T>(): Promise<T> {
    return this.refuse();
  }
  async readPdf<T>(): Promise<T> {
    return this.refuse();
  }
  async transcribeAudio(_request: LlmAudioRequest): Promise<LlmTranscript> {
    return this.refuse();
  }
  async transcribeRecordings(_request: LlmRecordingsRequest): Promise<LlmHeard> {
    return this.refuse();
  }
}
