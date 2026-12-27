import { describe, expect, it } from 'vitest';
import { firstSentence } from './first-sentence';

describe('firstSentence', () => {
  it.each([
    [
      'You fixed this before. Now do it here. Twice.',
      'You fixed this before.',
      'Now do it here. Twice.',
    ],
    ['One sentence only.', 'One sentence only.', ''],
    ['No full stop', 'No full stop', ''],
    ['It grew 1.8% on Rs. 5 crore. Say so.', 'It grew 1.8% on Rs. 5 crore.', 'Say so.'],
    ['Ask Dr. Rao first. Then act.', 'Ask Dr. Rao first.', 'Then act.'],
    ['Say “I did this.” Then stop.', 'Say “I did this.”', 'Then stop.'],
    ['Can you ship? Yes.', 'Can you ship?', 'Yes.'],
    ['', '', ''],
  ])('%j', (text, first, rest) => expect(firstSentence(text)).toEqual({ first, rest }));
});
