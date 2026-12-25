import type { AiResume } from '@/modules/profile/types';

/** A made-up resume. Every person, company and school here is fictional. */
export const FICTIONAL_RESUME_LINES = [
  'Asha Sample',
  'Senior Product Manager - Bengaluru',
  '',
  'Summary',
  'Product manager with 6 years in payments and checkout for small businesses.',
  '',
  'Experience',
  'Lantern Labs (fictional) - Senior Product Manager, Jan 2022 to now, Bengaluru',
  '- Cut checkout drop-off from 31% to 22% in two quarters.',
  '- Led a team of 6 across design and engineering.',
  'Paperboat Systems (fictional) - Product Analyst, Jul 2018 to Dec 2021, Pune',
  '- Built the weekly merchant health report used by 40 account managers.',
  '',
  'Education',
  'B.Tech, Computer Science, Example Institute of Technology, 2014 to 2018',
  '',
  'Skills: SQL, Experiment design, Pricing',
];

export const FICTIONAL_RESUME_TEXT = FICTIONAL_RESUME_LINES.join('\n');

/** What a careful reading of the resume above looks like. Used to script the fake AI. */
export const FICTIONAL_AI_RESUME: AiResume = {
  readable: true,
  fullName: { value: 'Asha Sample', source: 'Asha Sample' },
  headline: {
    value: 'Senior Product Manager',
    source: 'Senior Product Manager - Bengaluru',
  },
  location: { value: 'Bengaluru', source: 'Senior Product Manager - Bengaluru' },
  summary: {
    value: 'Product manager with 6 years in payments and checkout for small businesses.',
    source: 'Product manager with 6 years in payments and checkout for small businesses.',
  },
  experience: [
    {
      company: 'Lantern Labs (fictional)',
      title: 'Senior Product Manager',
      location: 'Bengaluru',
      startYear: 2022,
      startMonth: 1,
      endYear: null,
      endMonth: null,
      isCurrent: true,
      source: 'Lantern Labs (fictional) - Senior Product Manager, Jan 2022 to now, Bengaluru',
      highlights: [
        {
          text: 'Cut checkout drop-off from 31% to 22% in two quarters.',
          source: 'Cut checkout drop-off from 31% to 22% in two quarters.',
        },
        {
          text: 'Led a team of 6 across design and engineering.',
          source: 'Led a team of 6 across design and engineering.',
        },
      ],
    },
    {
      company: 'Paperboat Systems (fictional)',
      title: 'Product Analyst',
      location: 'Pune',
      startYear: 2018,
      startMonth: 7,
      endYear: 2021,
      endMonth: 12,
      isCurrent: false,
      source: 'Paperboat Systems (fictional) - Product Analyst, Jul 2018 to Dec 2021, Pune',
      highlights: [
        {
          text: 'Built the weekly merchant health report used by 40 account managers.',
          source: 'Built the weekly merchant health report used by 40 account managers.',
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
      source: 'B.Tech, Computer Science, Example Institute of Technology, 2014 to 2018',
    },
  ],
  skills: [
    { name: 'SQL', source: 'Skills: SQL, Experiment design, Pricing' },
    { name: 'Experiment design', source: 'Skills: SQL, Experiment design, Pricing' },
    { name: 'Pricing', source: 'Skills: SQL, Experiment design, Pricing' },
  ],
};
