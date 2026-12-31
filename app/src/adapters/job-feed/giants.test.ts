import { describe, expect, it } from 'vitest';
import { fairShare, Grouper, isForNewcomers, isOutsideTech } from './giants';

/** An employer with these openings: how many of each title, and the text they share. */
function openings(...lists: [count: number, title: string, text?: string][]) {
  const grouper = new Grouper();
  lists.forEach(([count, title, text], list) => {
    for (let n = 0; n < count; n += 1) {
      const id = `${list}-${n}`;
      grouper.add({ id, title: `${title}, unit ${n}`, place: 'Pune, India', url: id, text });
    }
  });
  return grouper.jobs();
}
const count = <Item>(list: Item[], is: (item: Item) => boolean) => list.filter(is).length;
const SENIOR = 'You bring 8 years of experience.';

describe('who a job is for', () => {
  it('goes by the years it asks for, then by its title', () => {
    const isOpen = (title: string, text?: string) => isForNewcomers({ title, text });
    expect(isOpen('Software Engineer', 'Experience: 0-1 years.')).toBe(true);
    expect(isOpen('Software Engineer', 'Freshers are welcome to apply.')).toBe(true);
    expect(isOpen('Junior Analyst', 'At least 4 years of experience.')).toBe(false);
    expect(isOpen('Senior Manager', '1 year of experience with Excel.')).toBe(false);
    expect(isOpen('Graduate Trainee')).toBe(true);
    expect(isOpen('Associate')).toBe(false);
    expect(isOpen('Trainee Program Director')).toBe(false);
  });

  it('is outside tech only when the kind of work is known', () => {
    expect(isOutsideTech({ title: 'Relationship Manager' })).toBe(true);
    expect(isOutsideTech({ title: 'Staff Nurse' })).toBe(true);
    expect(isOutsideTech({ title: 'Java Developer' })).toBe(false);
    expect(isOutsideTech({ title: 'Zyx' })).toBe(false);
  });
});

describe('the share of one employer', () => {
  it('keeps a quarter for newcomers and four in ten outside tech, when there are so many', () => {
    const kept = fairShare(
      openings(
        [900, 'Java Developer', SENIOR],
        [400, 'Data Analyst', SENIOR],
        [300, 'Product Manager', SENIOR],
        [300, 'UX Designer', SENIOR],
        [300, 'Java Developer Trainee'],
        [300, 'Accountant', SENIOR],
      ),
      100,
    );
    expect(kept).toHaveLength(100);
    expect(new Set(kept.map((job) => job.id)).size).toBe(100);
    expect(count(kept, isForNewcomers)).toBeGreaterThanOrEqual(25);
    expect(count(kept, isOutsideTech)).toBeGreaterThanOrEqual(40);
    expect(count(kept, (job) => job.title.startsWith('UX'))).toBeGreaterThan(0);
  });

  it('takes every one when there are few, and fills the rest with others', () => {
    const kept = fairShare(
      openings([500, 'Java Developer', SENIOR], [3, 'Graduate Trainee Engineer'], [2, 'Teller']),
      100,
    );
    expect(kept).toHaveLength(100);
    expect(count(kept, isForNewcomers)).toBe(3);
    expect(count(kept, isOutsideTech)).toBe(2);
  });

  it('takes the same ones again the next day', () => {
    const jobs = openings([300, 'Java Developer', SENIOR], [300, 'Trainee'], [300, 'Accountant']);
    const kept = fairShare(jobs, 100);
    const known = new Map(kept.map((job) => [job.id, '']));
    const again = fairShare([...jobs].reverse(), 100, known);
    expect(count(again, (job) => known.has(job.id))).toBeGreaterThanOrEqual(95);
  });
});
