import { describe, expect, it } from 'vitest';
import { saysTheSame } from './same-words';

describe('saysTheSame', () => {
  it.each([
    ['Six people, shipping every week', 'The team is six people. They ship every week.'],
    ['Case round on Friday. The brief comes tomorrow', 'Next is a case round on Friday.'],
    ['The range is 45 to 52 lakh', 'So the range is 45 to 52.'],
    ['Anything', 'Yes, we do.'],
  ])('%s', (text, quote) => expect(saysTheSame(text, quote)).toBe(true));

  it.each([
    ['You led the pricing work', 'I sat with twelve shops until we found out why.'],
    // Another language tells more than its own English line does.
    ['They want somebody hands-on', 'हमें ऐसा इंसान चाहिए जो खुद काम करे'],
  ])('%s, in other words', (text, quote) => expect(saysTheSame(text, quote)).toBe(false));
});
