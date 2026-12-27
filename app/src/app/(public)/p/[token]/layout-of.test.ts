import { describe, expect, it } from 'vitest';
import { sectionsOf, shapeOf, sizeOf } from './layout-of';

const LONG = 'I would measure where merchants leave. '.repeat(20).trim();

describe('the public pitch page', () => {
  it('cuts the case study at its own headings and loses no words', () => {
    const body =
      'A word first.\n\nWhat I noticed\n\nOne fact.\n\nAnother.\n\nThe plan\n\nI would start.';
    expect(sectionsOf(body)).toEqual([
      { heading: null, paragraphs: ['A word first.'] },
      { heading: 'What I noticed', paragraphs: ['One fact.', 'Another.'] },
      { heading: 'The plan', paragraphs: ['I would start.'] },
    ]);
  });

  it('sets short sections side by side and long ones under each other', () => {
    const short = { heading: 'A', paragraphs: ['Short.'] };
    expect(shapeOf([short, short])).toBe('columns');
    expect(shapeOf([short, { heading: 'B', paragraphs: [LONG] }])).toBe('rows');
    expect(shapeOf([short])).toBe('rows');
    expect(shapeOf([{ heading: null, paragraphs: ['Hello.'] }, short])).toBe('rows');
  });

  it('sets a long idea smaller', () => {
    expect(sizeOf('Retry failed autopay on salary day')).toBe('short');
    expect(sizeOf('x'.repeat(60))).toBe('medium');
    expect(sizeOf('x'.repeat(140))).toBe('long');
  });
});
