import {
  LlmError,
  type LlmAudioRequest,
  type LlmHeard,
  type LlmPdfRequest,
  type LlmPort,
  type LlmRecordingsRequest,
  type LlmStructuredRequest,
  type LlmTextRequest,
  type LlmTranscript,
} from '@/ports/llm';
import { hearFrom } from './notetaker-responders';
import { isResponderSpec, responderFor, type Responder } from './pitch-responders';

export type { Responder };

type Recorded = {
  kind: 'text' | 'structured' | 'pdf' | 'audio';
  system?: string;
  prompt?: string;
  task?: string;
  quality?: 'fast' | 'quality';
  data?: { label: string; text: string }[];
  recordings?: string[];
};

class ScriptedError {
  constructor(readonly error: Error) {}
}

export interface FakeLlmOptions {
  /**
   * Canned answers by task name, used when nothing is scripted. Reusable. A fixture of the
   * form `{ "$responder": "<name>", ... }` is answered by that responder instead.
   */
  fixtures?: Record<string, unknown>;
}

/**
 * A scripted stand-in for the model. It returns only what a test queued with `script()`,
 * or the fixture for the request's `task`, and throws otherwise, so nothing invented can
 * reach a screen by accident.
 */
export class FakeLlm implements LlmPort {
  readonly requests: Recorded[] = [];
  /** Transcribe made-up recordings from the words written into them. */
  hears = false;
  private readonly queue: unknown[] = [];
  private readonly standing = new Map<string, Responder>();
  private readonly fixtures: Record<string, unknown>;

  constructor(options: FakeLlmOptions = {}) {
    this.fixtures = options.fixtures ?? {};
  }

  /** Make the next call fail with this error. */
  scriptError(error: Error): void {
    this.queue.push(new ScriptedError(error));
  }

  /**
   * Queue answers for the next calls, in order. An answer may be a function of the
   * request, for tests whose answer depends on what was asked.
   */
  script(...responses: unknown[]): void {
    this.queue.push(...responses);
  }

  /**
   * Answer every call for `task` with this responder, ahead of anything queued. For a side
   * call whose place in the order of calls is not what a test is about.
   */
  answer(task: string, responder: Responder): void {
    this.standing.set(task, responder);
  }

  async generateText(request: LlmTextRequest): Promise<string> {
    this.record('text', request);
    return String(this.next(request));
  }

  async generateStructured<T>(request: LlmStructuredRequest<T>): Promise<T> {
    this.record('structured', request);
    return this.checked(request, this.next(request));
  }

  async readPdf<T>(request: LlmPdfRequest<T>): Promise<T> {
    this.record('pdf', request);
    return this.checked(request, this.next(request));
  }

  /**
   * A queued answer first. Otherwise, when the task has the fixture `"hear"` (or a test set
   * `hears`), the words written into the made-up recording itself.
   */
  async transcribeAudio(request: LlmAudioRequest): Promise<LlmTranscript> {
    this.requests.push({ kind: 'audio', task: request.task });
    const canHear =
      this.hears || (request.task !== undefined && this.fixtures[request.task] === 'hear');
    if (this.queue.length === 0 && canHear) return hearFrom(request.audio);
    return this.next() as LlmTranscript;
  }

  /**
   * A queued answer first. Otherwise the words written into each made-up recording; and for a
   * real one, such as the tone of a test browser, the words the task's fixture has by its name.
   */
  async transcribeRecordings(request: LlmRecordingsRequest): Promise<LlmHeard> {
    this.requests.push({
      kind: 'audio',
      task: request.task,
      recordings: request.recordings.map(({ name }) => name),
    });
    if (this.queue.length > 0) return this.next() as LlmHeard;
    const fixture = request.task === undefined ? undefined : this.fixtures[request.task];
    if (!this.hears && !fixture) return this.next() as LlmHeard;
    const canned = (fixture ?? {}) as Record<string, string>;
    return Object.fromEntries(
      request.recordings.map(({ name, audio }) => {
        const heard = hearFrom(audio);
        const text = canned[name];
        if (heard.segments.length > 0 || !text) return [name, heard];
        return [name, { text, segments: [{ startSeconds: 0, endSeconds: 1, text }] }];
      }),
    );
  }

  /** Like the real adapters: output that does not fit the schema is an error, never passed on. */
  private checked<T>(request: LlmStructuredRequest<T>, value: unknown): T {
    const parsed = request.schema.safeParse(value);
    if (!parsed.success) {
      throw new LlmError('invalid_output', 'FakeLlm: the scripted answer does not fit the schema.');
    }
    return parsed.data;
  }

  private record(kind: Recorded['kind'], request: LlmTextRequest): void {
    this.requests.push({
      kind,
      system: request.system,
      prompt: request.prompt,
      task: request.task,
      quality: request.quality,
      data: request.data,
    });
  }

  private next(request?: LlmTextRequest): unknown {
    const task = request?.task;
    const standing = task === undefined ? undefined : this.standing.get(task);
    if (standing && request) return standing(request);
    if (this.queue.length > 0) {
      const item = this.queue.shift();
      if (item instanceof ScriptedError) throw item.error;
      return typeof item === 'function' && request ? (item as Responder)(request) : item;
    }
    if (task !== undefined && Object.hasOwn(this.fixtures, task)) {
      const fixture = this.fixtures[task];
      // A fixture may name a responder: an answer worked out from the request.
      return isResponderSpec(fixture) && request ? responderFor(fixture)(request) : fixture;
    }
    throw new Error('FakeLlm: nothing scripted. No AI provider is configured for this call.');
  }
}
