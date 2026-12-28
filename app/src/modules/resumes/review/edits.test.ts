import { describe, expect, it } from 'vitest';
import { jobKeys } from '../build';
import { ASHA } from '../fixtures';
import { DEFAULT_SETTINGS, type ResumeSettings } from '../types';
import { applyEdits, stateOf, withState, type Applied } from './edits';
import { linesEdit, reviewResume } from './engine';
import { settle } from './settle';
import type { Edit } from './types';

const START = stateOf(ASHA);
const KEYS = jobKeys(ASHA.experience);
const [, second] = KEYS as [(typeof KEYS)[number], (typeof KEYS)[number]];
const LINES = ASHA.experience[1]?.highlights as string[];
const done = (result: Applied) => {
  if (!result.ok) throw new Error(result.reason);
  return result;
};
const reword = (text: string | null, line = 1) => linesEdit(second.key, LINES, { [line]: text });

describe('changing a line', () => {
  it('puts the new words where the old ones were', () => {
    const { state, isProfile } = done(
      applyEdits(START, DEFAULT_SETTINGS, [reword('Moved 20 shops')]),
    );
    expect(state.experience[1]?.highlights.map((line) => line.text)).toEqual([
      LINES[0],
      'Moved 20 shops',
      LINES[2],
    ]);
    expect(isProfile).toBe(true);
  });
  it('keeps what was hidden hidden, and what was left alone left alone', () => {
    const settings: ResumeSettings = {
      ...DEFAULT_SETTINGS,
      hiddenLines: [second.lines[1] as string, second.lines[2] as string, 'gone:1'],
      review: { target: null, setAside: [`tense/${second.lines[1]}`] },
    };
    const result = done(applyEdits(START, settings, [reword('Moved 20 shops')]));
    const next = jobKeys(withState(ASHA, result.state).experience)[1]?.lines[1] as string;
    expect(next).not.toBe(second.lines[1]);
    expect(result.settings.hiddenLines).toEqual([next, second.lines[2], 'gone:1']);
    expect(result.settings.review.setAside).toEqual([`tense/${next}`]);
  });
  it('refuses when the line is no longer what the person saw', () => {
    const edit = linesEdit(second.key, [LINES[0] as string, 'Something else'], { 1: 'New' });
    expect(applyEdits(START, DEFAULT_SETTINGS, [edit])).toEqual({ ok: false, reason: 'stale' });
    expect(applyEdits(START, DEFAULT_SETTINGS, [{ ...edit, job: 'nojob' } as Edit]).ok).toBe(false);
  });
  it('makes one line two, and takes one off', () => {
    const to = [
      { was: 0, text: 'One' },
      { was: null, text: 'Two' },
      { was: 2, text: LINES[2] as string },
    ];
    const { state } = done(
      applyEdits(START, DEFAULT_SETTINGS, [{ kind: 'lines', job: second.key, from: LINES, to }]),
    );
    expect(state.experience[1]?.highlights.map((line) => line.text)).toEqual([
      'One',
      'Two',
      LINES[2],
    ]);
  });
});

describe('undo', () => {
  const contact = { kind: 'contact' as const, email: 'a@example.com', links: ['a.example.com'] };
  const dates = {
    startYear: 2019,
    startMonth: 6,
    endYear: 2022,
    endMonth: 2,
    isCurrent: false,
  };
  const CHANGES: [string, Edit[]][] = [
    ['a line', [reword('New words')]],
    ['a line taken off', [reword(null, 0)]],
    [
      'two lines from one',
      [
        {
          kind: 'lines',
          job: second.key,
          from: LINES,
          to: [
            { was: 0, text: 'A' },
            { was: null, text: 'B' },
            { was: 1, text: 'C' },
            { was: 2, text: 'D' },
          ],
        },
      ],
    ],
    ['the summary', [{ kind: 'summary', from: ASHA.summary as string, to: 'Short.' }]],
    ['the headline', [{ kind: 'headline', from: ASHA.headline as string, to: '' }]],
    ['skills', [{ kind: 'skills', from: ASHA.skills, to: ['SQL', 'Python'] }]],
    ['dates', [{ kind: 'dates', job: second.key, from: dates, to: { ...dates, startYear: 2018 } }]],
    ['a break', [{ kind: 'addJob', at: 1, title: 'Career break', company: 'Family', dates }]],
    ['contact lines', [contact]],
    ['hidden lines', [{ kind: 'hide', lines: [second.lines[0] as string], isHidden: true }]],
    ['the design', [{ kind: 'format', to: 'compact' }]],
    [
      'two at once',
      [reword('New words'), { kind: 'aside', ids: ['tense/abc:def'], isAside: true }],
    ],
  ];
  it.each(CHANGES)('puts back %s', (_, edits) => {
    const settings: ResumeSettings = {
      ...DEFAULT_SETTINGS,
      hiddenLines: [second.lines[1] as string],
    };
    const first = done(applyEdits(START, settings, edits));
    const back = done(applyEdits(first.state, first.settings, first.undo));
    expect(withState(ASHA, back.state)).toEqual(ASHA);
    expect(back.settings).toEqual(settings);
  });
});

describe('dealing with a finding', () => {
  const source = {
    ...ASHA,
    experience: ASHA.experience.map((job, index) =>
      index === 1 ? { ...job, highlights: ['Handled customer queries on call and chat'] } : job,
    ),
  };
  const input = { source, settings: DEFAULT_SETTINGS, today: new Date('2026-12-29') };
  const finding = reviewResume(input).open.find((item) => item.quote?.startsWith('Handled'));
  const key = jobKeys(source.experience)[1]?.key as string;
  const from = source.experience[1]?.highlights as string[];
  const isAsked = (after: typeof input) =>
    reviewResume(after).open.some(
      (item) => item.check === 'no-number' && item.place.kind === 'line' && item.place.job === 1,
    );

  it('is over when a number is in', () => {
    if (!finding) throw new Error('nothing found');
    const { edits, after } = settle(input, finding, [
      linesEdit(key, from, { 0: 'Handled 60 customer queries a day on call and chat' }),
    ]);
    expect(edits).toHaveLength(1);
    expect(isAsked(after as typeof input)).toBe(false);
  });
  it('is over without one too: the same question is not asked again', () => {
    if (!finding) throw new Error('nothing found');
    const { edits, after, result } = settle(input, finding, [
      linesEdit(key, from, { 0: 'Handled customer queries on call and chat for the north region' }),
    ]);
    expect(edits).toHaveLength(2);
    expect(isAsked(after as typeof input)).toBe(false);
    // And undo asks it again.
    const { state, settings, undo } = done(result);
    const back = done(applyEdits(state, settings, undo));
    expect(back.settings.review.setAside).toEqual([]);
    expect(isAsked({ ...input, source: withState(source, back.state) })).toBe(true);
  });
});

describe('lines typed on the Resume screen', () => {
  const points = ['Built it in Go', 'Used by 300 people'];
  const typed: ResumeSettings = {
    ...DEFAULT_SETTINGS,
    extras: {
      ...DEFAULT_SETTINGS.extras,
      projects: [{ title: 'Refund tracker', link: '', dates: '', points }],
      achievements: ['Won the hack day'],
    },
  };
  const at = { kind: 'extra' as const, list: 'project' as const, at: 0 };
  it('changes a line of a project, and puts it back', () => {
    const next = ['Built it in Go', 'Used by 400 people'];
    const { settings, undo, isProfile } = done(
      applyEdits(START, typed, [{ ...at, from: points, to: next }]),
    );
    expect(settings.extras.projects[0]).toMatchObject({ title: 'Refund tracker', points: next });
    expect(settings.extras.achievements).toEqual(['Won the hack day']);
    expect(isProfile).toBe(false);
    expect(done(applyEdits(START, settings, undo)).settings.extras).toEqual(typed.extras);
  });
  it('refuses one that changed since, and more lines than there is room for', () => {
    expect(applyEdits(START, typed, [{ ...at, from: ['Other'], to: [] }])).toMatchObject({
      reason: 'stale',
    });
    const six = ['1', '2', '3', '4', '5', '6'];
    expect(applyEdits(START, typed, [{ ...at, from: points, to: six }])).toMatchObject({
      reason: 'full',
    });
  });
});
