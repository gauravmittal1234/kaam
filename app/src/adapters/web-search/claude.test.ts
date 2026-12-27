import { describe, expect, it } from 'vitest';
import { LlmError } from '@/ports/llm';
import { ClaudeWebSearch, readCited } from './claude';

const KEY = 'test-key-0123456789';
const cite = (url: string, title: string | null = 'A page', cited_text = 'some words') => ({
  type: 'web_search_result_location',
  url,
  title,
  cited_text,
  encrypted_index: 'x',
});
const text = (words: string, citations: unknown[] = []) => ({
  type: 'text',
  text: words,
  citations,
});
const read = (...blocks: unknown[]) => readCited(blocks as Parameters<typeof readCited>[0]);

describe('reading an answer with its sources', () => {
  it('numbers each source once and marks what it backs', () => {
    const answer = read(
      text('One.', [cite('https://a.example/1')]),
      { type: 'server_tool_use', id: 's', name: 'web_search', input: {} },
      text(' Two.', [cite('https://b.example/2'), cite('https://a.example/1')]),
    );
    expect(answer.text).toBe('One.[1] Two.[2][1]');
    expect(answer.sources.map((source) => source.url)).toEqual([
      'https://a.example/1',
      'https://b.example/2',
    ]);
  });

  it('keeps no link that is not plain https, and trusts no number the model typed', () => {
    const answer = read(
      text('See [7].', [cite('javascript:alert(1)'), cite('http://plain.example/')]),
    );
    expect(answer).toEqual({ text: 'See (7).', sources: [] });
  });

  it('shortens what it keeps of a page and names an untitled one by its host', () => {
    const { sources } = read(text('x', [cite('https://a.example/1', null, 'w'.repeat(900))]));
    expect(sources[0]?.title).toBe('a.example');
    expect(sources[0]?.quote).toHaveLength(150);
  });
});

/** One answer as the service streams it. */
function reply(words: string, stop: string): Response {
  const events = [
    {
      type: 'message_start',
      message: {
        id: 'm',
        type: 'message',
        role: 'assistant',
        model: 'm',
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: words } },
    { type: 'content_block_stop', index: 0 },
    {
      type: 'message_delta',
      delta: { stop_reason: stop, stop_sequence: null },
      usage: { output_tokens: 5, server_tool_use: { web_search_requests: 3 } },
    },
    { type: 'message_stop' },
  ];
  return new Response(
    events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''),
    { headers: { 'content-type': 'text/event-stream' } },
  );
}

function setup(...responses: Response[]) {
  const bodies: Record<string, unknown>[] = [];
  const search = new ClaudeWebSearch({
    apiKey: KEY,
    model: 'some-model',
    maxRetries: 0,
    fetch: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return responses.shift() ?? new Response(null, { status: 500 });
    },
  });
  const run = () =>
    search.search({
      task: 't',
      system: 'Look it up.',
      question: 'What does it sell?',
      data: [{ label: 'company', text: 'Tidewater Pay' }],
      maxSearches: 8,
    });
  return { bodies, run };
}

describe('searching', () => {
  it('goes on with a paused search, on what is left of its budget', async () => {
    const { bodies, run } = setup(reply('Half', 'pause_turn'), reply(' and half.', 'end_turn'));
    expect((await run()).text).toBe('Half and half.');
    expect(bodies).toHaveLength(2);
    expect(bodies[0]?.tools).toMatchObject([
      { type: 'web_search_20260318', max_uses: 8, allowed_callers: ['direct'] },
    ]);
    expect((bodies[1]?.messages as unknown[]).length).toBe(2);
  });

  it.each([
    ['refusal', 'rejected_input'],
    ['max_tokens', 'invalid_output'],
  ])('fails on %s', async (stop, kind) => {
    const { run } = setup(reply('Some', stop));
    const error = await run().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(LlmError);
    expect((error as LlmError).kind).toBe(kind);
  });

  it('never puts the key in an error', async () => {
    const { run } = setup(new Response('no', { status: 401 }));
    const error = await run().catch((caught: unknown) => caught);
    expect(JSON.stringify(error) + String(error)).not.toContain(KEY);
  });
});
