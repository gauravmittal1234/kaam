import type { LlmTextRequest } from '@/ports/llm';

/** Shortens by taking checked sentences as they stand. For tests only. */
export function doorsShortFrom(request: LlmTextRequest): unknown {
  const text = request.data?.find((section) => section.label === 'sentences')?.text ?? '';
  const all = [...text.matchAll(/^\[(\d+)\] (.*)$/gm)].map((match) => ({
    text: match[2] as string,
    from: [Number(match[1])],
  }));
  const short = [...all].sort((a, b) => a.text.length - b.text.length);
  return { note: short.slice(0, 1), message: all.slice(0, 2), whatsapp: short.slice(0, 1) };
}

/** Reads practice answers by plain rules: what it quotes is really in them. For tests only. */
export function practiceReviewFrom(request: LlmTextRequest): unknown {
  const text = (label: string) =>
    request.data?.find((section) => section.label === label)?.text ?? '';
  const highlight = /^- (.*)$/m.exec(text('resume'))?.[1] ?? '';
  const answers = [...text('answers').matchAll(/^\[(\d+)\] [^\n]*\nAnswer: ([^\n]*)/gm)];
  return {
    answers: answers.map((match) => {
      const sentences = (match[2] as string)
        .split(/(?<=[.!?])\s+/)
        .map((sentence) => sentence.trim())
        .filter((sentence) => sentence.split(/\s+/).length >= 4);
      const example = sentences.find((sentence) => /\bI\b/.test(sentence)) ?? '';
      const result = sentences.find((sentence) => /\d|came down|went up|fell/.test(sentence)) ?? '';
      const parts = sentences
        .slice(0, 3)
        .map((sentence) => ({ text: sentence, from: 'answer', quote: sentence }));
      return {
        number: Number(match[1]),
        answered: sentences.length > 1 ? 'yes' : sentences.length === 1 ? 'partly' : 'no',
        example,
        result,
        worked: example
          ? 'You started from something you did yourself, so it is easy to believe.'
          : 'You kept to the question and did not wander.',
        change: result
          ? 'Say the result first, then how you got there.'
          : 'End with what changed because of it, even in plain words.',
        stronger: [
          ...parts,
          ...(highlight
            ? [
                {
                  text: highlight.replace(/^As [^:]*: /, ''),
                  from: 'resume',
                  quote: highlight.replace(/^As [^:]*: /, ''),
                },
              ]
            : []),
          { text: 'It is the kind of problem I want to work on next.', from: 'link', quote: '' },
        ],
      };
    }),
  };
}
