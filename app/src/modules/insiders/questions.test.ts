import { describe, expect, it } from 'vitest';
import { NOTE_MAX, TOPICS } from './constants';
import { hasQuestion, STARTERS, toggleQuestion } from './questions';

const [first, second] = STARTERS.team;

describe('questions to start from', () => {
  it('has some for every topic, and none asks for what insiders agree not to give', () => {
    for (const topic of TOPICS) {
      expect(STARTERS[topic]).toHaveLength(3);
      expect(STARTERS[topic].join(' ')).not.toMatch(
        /refer|recommend me|questions they ask|salary/i,
      );
    }
  });

  it('adds one to a note on its own line and takes only that one out', () => {
    const both = toggleQuestion(toggleQuestion('My own words.', first), second);
    expect(both).toBe(`My own words.\n${first}\n${second}`);
    expect(hasQuestion(both, first)).toBe(true);
    expect(toggleQuestion(both, first)).toBe(`My own words.\n${second}`);
    expect(toggleQuestion(first, first)).toBe('');
  });

  it('leaves a full note as it is', () => {
    const full = 'a'.repeat(NOTE_MAX);
    expect(toggleQuestion(full, first)).toBe(full);
  });
});
