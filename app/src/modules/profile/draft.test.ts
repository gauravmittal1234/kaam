import { describe, expect, it } from 'vitest';
import { toResumeDraft } from './draft';
import { resumeDraftSchema, type AiResume } from './types';

const RESUME = `Asha Sample
Product Manager · Bengaluru

Lantern Labs (fictional) — Senior Product Manager, 2022 to now
• Cut checkout drop-off from 31% to 22% in two quarters.
• Led a team of 6 across design and engineering.

Education
B.Tech, Computer Science, Example Institute of Technology, 2014–2018

Skills: SQL, Experiment design`;

function ai(overrides: Partial<AiResume> = {}): AiResume {
  return {
    readable: true,
    fullName: { value: 'Asha Sample', source: 'Asha Sample' },
    headline: { value: 'Product Manager', source: 'Product Manager · Bengaluru' },
    location: { value: 'Bengaluru', source: 'Product Manager · Bengaluru' },
    summary: null,
    experience: [
      {
        company: 'Lantern Labs (fictional)',
        title: 'Senior Product Manager',
        location: null,
        startYear: 2022,
        startMonth: null,
        endYear: null,
        endMonth: null,
        isCurrent: true,
        source: 'Lantern Labs (fictional) — Senior Product Manager, 2022 to now',
        highlights: [
          {
            text: 'Cut checkout drop-off from 31% to 22% in two quarters.',
            source: 'Cut checkout drop-off from 31% to 22% in two quarters.',
          },
        ],
      },
    ],
    education: [
      {
        institution: 'Example Institute of Technology',
        degree: 'B.Tech',
        fieldOfStudy: 'Computer Science',
        startYear: 2014,
        endYear: 2018,
        source: 'B.Tech, Computer Science, Example Institute of Technology, 2014–2018',
      },
    ],
    skills: [
      { name: 'SQL', source: 'Skills: SQL, Experiment design' },
      { name: 'Experiment design', source: 'Skills: SQL, Experiment design' },
    ],
    ...overrides,
  };
}

describe('toResumeDraft', () => {
  it('turns a clean reading into a valid draft with stable keys and its quotes', () => {
    const draft = toResumeDraft(ai(), RESUME);
    expect(draft).not.toBeNull();
    expect(resumeDraftSchema.parse(draft)).toEqual(draft);
    expect(draft?.fullName).toEqual({ value: 'Asha Sample', source: 'Asha Sample' });
    expect(draft?.experience[0]).toMatchObject({
      key: 'exp-0',
      company: 'Lantern Labs (fictional)',
      isCurrent: true,
      source: 'Lantern Labs (fictional) — Senior Product Manager, 2022 to now',
    });
    expect(draft?.experience[0]?.highlights[0]?.key).toBe('exp-0-0');
    expect(draft?.education[0]?.key).toBe('edu-0');
    expect(draft?.skills.map((skill) => skill.key)).toEqual(['skill-0', 'skill-1']);
  });

  it('accepts a quote that differs only in spacing, case or typographic marks', () => {
    const draft = toResumeDraft(
      ai({
        skills: [{ name: 'SQL', source: 'skills:   sql,\nexperiment design' }],
        education: [
          {
            institution: 'Example Institute of Technology',
            degree: null,
            fieldOfStudy: null,
            startYear: null,
            endYear: null,
            source: 'Example Institute of Technology, 2014-2018',
          },
        ],
      }),
      RESUME,
    );
    expect(draft?.skills[0]?.source).not.toBeNull();
    expect(draft?.education[0]?.source).not.toBeNull();
  });

  it('finds a line that differs only in its last full stop, its spaces, quotes or dashes', () => {
    const [job] = ai().experience as [AiResume['experience'][number]];
    const sourcesOf = (said: string[], resume: string) =>
      toResumeDraft(
        ai({
          experience: [{ ...job, highlights: said.map((text) => ({ text, source: text })) }],
        }),
        resume,
      )?.experience[0]?.highlights.map(({ source }) => source);
    expect(
      sourcesOf(
        [
          'Cut checkout drop-off from 31% to 22% in two quarters.',
          'Ran the "Fast lane" pilot - 300 shops;',
        ],
        'Cut  checkout drop‑off from 31% to 22% in two quarters\nRan the «Fast lane» pilot — 300 shops',
      ),
    ).not.toContain(null);
    // Nothing more: another word, another number, or the start of a longer one is asked about.
    expect(
      sourcesOf(
        ['Cut drop-off by 1.', 'Cut drop-off by 15.', 'Cut the drop-off by 15%.', 'Raised 2.'],
        'Cut drop-off by 15%\nRaised 2.5 crore',
      ),
    ).toEqual([null, null, null, null]);
  });

  it('drops a quote that is not in the resume, and keeps the item for the candidate to check', () => {
    const draft = toResumeDraft(
      ai({ skills: [{ name: 'Kubernetes', source: 'Ran Kubernetes clusters at scale' }] }),
      RESUME,
    );
    expect(draft?.skills).toEqual([{ key: 'skill-0', name: 'Kubernetes', source: null }]);
  });

  it('cleans what the AI sent: trims, cuts to length, drops blanks and impossible dates, removes repeats', () => {
    const base = ai();
    const draft = toResumeDraft(
      ai({
        headline: { value: '   ', source: '' },
        summary: { value: 'x'.repeat(5000), source: '' },
        experience: [
          {
            ...(base.experience[0] as AiResume['experience'][number]),
            company: '  Lantern Labs (fictional)  ',
            startYear: 20220,
            startMonth: 13,
            endYear: 2023.5,
            isCurrent: false,
            highlights: [
              { text: '', source: '' },
              { text: 'h'.repeat(700), source: '' },
            ],
          },
          { ...(base.experience[0] as AiResume['experience'][number]), company: '', title: '' },
        ],
        skills: [
          { name: 'SQL', source: '' },
          { name: 'sql', source: '' },
          { name: '', source: '' },
        ],
      }),
      RESUME,
    );
    expect(draft?.headline).toBeNull();
    expect(draft?.summary?.value).toHaveLength(2000);
    expect(draft?.experience).toHaveLength(1);
    expect(draft?.experience[0]).toMatchObject({
      company: 'Lantern Labs (fictional)',
      startYear: null,
      startMonth: null,
      endYear: null,
    });
    expect(draft?.experience[0]?.highlights).toHaveLength(1);
    expect(draft?.experience[0]?.highlights[0]?.text).toHaveLength(600);
    expect(draft?.skills.map((skill) => skill.name)).toEqual(['SQL']);
    expect(resumeDraftSchema.safeParse(draft).success).toBe(true);
  });

  it('does not doubt what the resume says word for word, however it was quoted', () => {
    const wrong = 'not a line of it';
    const draft = toResumeDraft(
      ai({
        headline: { value: 'Product Manager', source: wrong },
        // Only the city of a school further down.
        location: { value: 'Pune', source: wrong },
        skills: [
          { name: 'SQL', source: wrong },
          // Inside another word, and nowhere at all.
          { name: 'QL', source: wrong },
          { name: 'Go', source: wrong },
        ],
      }),
      `${RESUME}\nExample School, Pune`,
    );
    expect(draft?.headline?.source).toBe('Product Manager · Bengaluru');
    expect(draft?.location?.source).toBeNull();
    expect(draft?.skills.map((skill) => skill.source)).toEqual([
      'Skills: SQL, Experiment design',
      null,
      null,
    ]);
  });

  it('caps how many items it keeps', () => {
    const many = Array.from({ length: 200 }, (_, index) => ({
      name: `Skill ${index}`,
      source: '',
    }));
    expect(toResumeDraft(ai({ skills: many }), RESUME)?.skills).toHaveLength(80);
  });

  it('returns null when the AI says it could not read a resume, or found nothing', () => {
    expect(toResumeDraft(ai({ readable: false }), RESUME)).toBeNull();
    expect(
      toResumeDraft(
        ai({
          fullName: null,
          headline: null,
          location: null,
          experience: [],
          education: [],
          skills: [],
        }),
        RESUME,
      ),
    ).toBeNull();
  });
});
