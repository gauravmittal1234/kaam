import type { LlmTextRequest, LlmTranscript } from '@/ports/llm';

/**
 * Stand-ins for the notetaker's AI calls, for tests and the browser tests. They "hear" only
 * what a test wrote into the made-up recording, and take their notes from the transcript
 * they are given, so nothing appears on a screen that a test did not say.
 */

const LINE = /^(\d+(?:\.\d+)?)\|(\d+(?:\.\d+)?)\|(.+)$/;

/** Reads `start|end|words` lines from a made-up recording (`spokenAudio` in `src/test`). */
export function hearFrom(audio: Uint8Array): LlmTranscript {
  const segments = new TextDecoder()
    .decode(audio)
    .split('\n')
    .flatMap((line) => {
      const match = LINE.exec(line);
      return match
        ? [
            {
              startSeconds: Number(match[1]),
              endSeconds: Number(match[2]),
              text: match[3] as string,
            },
          ]
        : [];
    });
  return { text: segments.map((segment) => segment.text).join(' '), segments };
}

interface Line {
  who: string;
  text: string;
}

/** Notes the way a careful reader would take them, by plain rules over the transcript. */
export function notesFrom(request: LlmTextRequest): unknown {
  const transcript = request.data?.find((section) => section.label === 'transcript')?.text ?? '';
  const lines: Line[] = [
    ...transcript.matchAll(/^\[\d+\] \d+:\d\d(?::\d\d)? (You|Others|Someone): (.*)$/gm),
  ].map((match) => ({ who: match[1] as string, text: match[2] as string }));
  // One microphone for a whole room names nobody.
  const others = lines.filter((line) => line.who !== 'You');
  const said = (words: RegExp) =>
    others
      .filter((line) => words.test(line.text) && !line.text.includes('?'))
      .map((line) => ({ text: `They said: ${line.text}`, quote: line.text }));
  return {
    questions: lines.flatMap((line, index) => {
      if (line.who === 'You' || !line.text.includes('?')) return [];
      const next = lines[index + 1];
      const answer = next && next.who !== 'Others' ? next.text : null;
      return [
        {
          question: line.text,
          quote: line.text,
          answer: answer ? { text: `You said: ${answer}`, quote: answer } : null,
        },
      ];
    }),
    answers: lines
      .filter((line) => line.who === 'You')
      .slice(0, 3)
      .map((line) => ({ text: `You said: ${line.text}`, quote: line.text })),
    role: said(/\brole\b/i),
    team: said(/\bteam\b/i),
    pay: said(/\b(pay|lakh|CTC)\b/i),
    process: said(/\brounds?\b/i),
    nextSteps: said(/\bnext\b/i),
    followUps: lines
      .filter((line) => /\bsend\b/i.test(line.text))
      .map((line) => ({ text: `Follow up on: ${line.text}`, quote: line.text })),
    wentWell: others
      .filter((line) => /\b(good|great) (answer|example|point)\b/i.test(line.text))
      .map((line) => ({ text: `They said: ${line.text}`, quote: line.text })),
    prepare: said(/\bnext\b/i).map((point) => ({
      text: 'Get ready for what they named as the next step.',
      quote: point.quote,
    })),
    practice: lines
      .filter((line) => line.who === 'You')
      .slice(0, 1)
      .map((line) => ({ text: 'You could add one number to this answer.', quote: line.text })),
    thankYou: (others[0] ? said(/\bteam\b/i).slice(0, 1) : []).map((point) => ({
      text: 'It was good to hear how the team works.',
      quote: point.quote,
    })),
  };
}

/** The second pass: every note is supported, unless it contains one of `reject`. */
export const checkFrom =
  (reject: string[] = []) =>
  (request: LlmTextRequest): unknown => {
    const pairs = request.data?.find((section) => section.label === 'pairs')?.text ?? '';
    return {
      verdicts: [...pairs.matchAll(/^\[(\d+)\] (?:Note|Suggestion): (.*)$/gm)].map((match) => ({
        index: Number(match[1]),
        supported: !reject.some((part) => (match[2] as string).includes(part)),
      })),
    };
  };
