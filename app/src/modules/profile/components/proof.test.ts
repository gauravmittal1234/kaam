import { describe, expect, it } from 'vitest';
import { figureIn, findProof } from './proof';

describe('figureIn', () => {
  it.each([
    ['Cut checkout drop-off from 31% to 22% in two quarters.', '31% to 22%'],
    ['Led a team of 6 across design and engineering.', '6'],
    ['Grew revenue to ₹4.5 crore in 2023', '₹4.5 crore'],
    ['Joined in 2021 and made it 3x faster', '3x'],
    ['Handled 12,000+ orders a day', '12,000+'],
    ['Ran the 2021 to 2023 plan', null],
    ['Built the dashboard the support team opens daily.', null],
  ])('%s', (line, figure) => {
    expect(figureIn(line)).toBe(figure);
  });
});

describe('findProof', () => {
  const job = (company: string, ...lines: string[]) => ({
    company,
    highlights: lines.map((text) => ({ text })),
  });
  it('puts figures with a unit first and takes three', () => {
    const proof = findProof([
      job('A', 'Led a team of 6.', 'Cut cost by 9%.'),
      job('B', 'Saved ₹40 lakh.', 'Shipped 14 releases.', 'Opened 3 offices.'),
    ]);
    expect(proof.map((it) => it.figure)).toEqual(['9%', '₹40 lakh', 'Team of 6']);
    expect(proof[0]).toMatchObject({ line: 'Cut cost by 9%.', company: 'A' });
  });
  it('makes nothing up', () => {
    expect(findProof([job('A', 'Built the thing.')])).toEqual([]);
  });
});
