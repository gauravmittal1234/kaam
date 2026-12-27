import { expect, it } from 'vitest';
import { searchLog } from './ActionLog';

it('takes a number for a record, and words for what was done', () => {
  expect(searchLog('  ')).toBeNull();
  expect(searchLog('106')).toEqual({ actions: [], subjectId: 106 });
  expect(searchLog('Settled Session')).toEqual({
    actions: ['insider_session.settle'],
    subjectId: null,
  });
  // Words nobody uses find nothing, not everything.
  expect(searchLog('zebra')).toEqual({ actions: [], subjectId: null });
});
