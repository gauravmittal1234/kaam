import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AboutFields, JobFields, SchoolFields } from './ProfileFields';
import { FIELD } from './review';
import type { ProfileDraft } from './use-profile-draft';
import { troubleIn, type Job, type School } from './use-profile-draft';

const ABOUT = { fullName: 'Asha Sample', headline: '', location: '', summary: '' };
const JOB = {
  uid: 'j1',
  ref: null,
  company: 'Lantern Labs (fictional)',
  title: 'Product Manager',
  location: '',
  startMonth: '',
  startYear: '2021',
  endMonth: '',
  endYear: '',
  isCurrent: true,
  highlights: [],
} as Job;
const SCHOOL = {
  uid: 's1',
  ref: null,
  institution: 'Harbour College (fictional)',
  degree: '',
  fieldOfStudy: '',
  startYear: '',
  endYear: '',
} as School;
/** Only what the fields read from it. */
const draft = (errorAt: (id: string) => string | undefined) =>
  ({
    about: ABOUT,
    sources: {},
    agreed: new Set(),
    isUnsure: () => false,
    errorAt,
  }) as unknown as ProfileDraft;

describe('what stops a profile from being saved', () => {
  it('names the control that settles it', () => {
    expect(troubleIn(ABOUT, [JOB], [SCHOOL])).toBeNull();
    expect(troubleIn({ ...ABOUT, fullName: ' ' }, [], [])?.target).toBe(FIELD.name);
    expect(troubleIn(ABOUT, [{ ...JOB, title: '' }], [])?.target).toBe(FIELD.of('j1', 'title'));
    expect(troubleIn(ABOUT, [], [{ ...SCHOOL, startYear: '20' }])?.target).toBe(
      FIELD.of('s1', 'start'),
    );
    // The year that is wrong, not the one before it.
    expect(troubleIn(ABOUT, [], [{ ...SCHOOL, startYear: '2016', endYear: '20' }])?.target).toBe(
      FIELD.of('s1', 'end'),
    );
  });

  it('is said beside each control it can be about', () => {
    const all = draft((id) => `Wrong at ${id}.`);
    const html = renderToStaticMarkup(
      <>
        <AboutFields draft={all} />
        <JobFields draft={all} job={{ ...JOB, isCurrent: false }} at={1} />
        <SchoolFields draft={all} school={SCHOOL} />
      </>,
    );
    for (const id of [
      FIELD.name,
      ...(['first', 'title', 'start', 'end'] as const).map((part) => FIELD.of('j1', part)),
      ...(['first', 'start', 'end'] as const).map((part) => FIELD.of('s1', part)),
    ]) {
      expect(html).toContain(`Wrong at ${id}.`);
    }
  });
});
