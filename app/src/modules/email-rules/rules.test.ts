import { describe, expect, it } from 'vitest';
import { brokenRules, rulesPrompt, signOffFor, wordsNeverToUse } from './rules';

describe('the words a rule says never to use', () => {
  it.each([
    ['Never mention my notice period', ['notice period']],
    ['never mention my notice period or salary.', ['notice period', 'salary']],
    ["Don't say “passionate”", ['passionate']],
    ['Don’t say passionate', ['passionate']],
    ['Do not talk about the layoffs', ['layoffs']],
    ['Avoid the word synergy', ['synergy']],
    ['Never use the words synergy, leverage or guru', ['synergy', 'leverage', 'guru']],
    ['Never use exclamation marks or em dashes', ['exclamation marks', 'em dashes']],
    ['No emojis', ['emoji']],
    // What only a reader can judge is never claimed to be checked.
    ['Never mention that I was laid off', []],
    ['Never use jargon', []],
    ['Never mention checkout or pricing in the first line', []],
    ['Never say bad things about my last employer', []],
    ['Keep it under 100 words', []],
    ['Sign off as Asha', []],
    ['Mention that I know Kannada', []],
  ])('%s', (rule, words) => expect(wordsNeverToUse(rule)).toEqual(words));
});

describe('a draft against the rules', () => {
  const rules = ['Never mention my notice period', 'No em dashes', 'Never say “pay”'];
  it('finds whole words, whatever their case, spacing or plural', () => {
    expect(brokenRules('My Notice  period is short.', rules)).toEqual([
      { rule: rules[0], words: ['notice period'] },
    ]);
    expect(brokenRules('Two notice-periods — really', rules).map((item) => item.rule)).toEqual([
      rules[0],
      rules[1],
    ]);
    expect(brokenRules('I run payments and noticed a period of growth.', rules)).toEqual([]);
  });
  it('takes odd signs in a word as they are', () => {
    expect(brokenRules('I write C++ daily', ['Never mention C++'])).toHaveLength(1);
    expect(brokenRules('anything', ['Never say “.*”'])).toEqual([]);
  });
});

describe('the sign-off', () => {
  it('is the whole name, or the first when a rule says so, and never anything else', () => {
    expect(signOffFor('Asha Sample', [])).toBe('Asha Sample');
    expect(signOffFor('Asha Sample', ['Sign off as asha.'])).toBe('Asha');
    expect(signOffFor('Asha Sample', ['Always sign my emails as “Asha”'])).toBe('Asha');
    expect(signOffFor('Asha Sample', ['Sign off as Asha, ex-CEO of Everything'])).toBe(
      'Asha Sample',
    );
  });
});

describe('what the AI is told', () => {
  it('is nothing without rules of style', () => {
    expect(rulesPrompt([])).toBe('');
    expect(rulesPrompt(['Sign off as Asha'])).toBe('');
  });
  it('is each rule in quotes, as a preference that is not a source', () => {
    const text = rulesPrompt(['Say "hello"', 'Keep it short']);
    expect(text).toContain('- "Say \\"hello\\""');
    expect(text).toContain('not a source');
  });
});
