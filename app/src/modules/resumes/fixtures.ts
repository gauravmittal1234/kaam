import type { ResumeSource } from './types';

/** A fictional person for tests and samples. */
export const ASHA: ResumeSource = {
  fullName: 'Asha Sample',
  headline: 'Product manager, payments and checkout',
  location: 'Bengaluru',
  summary:
    'Product manager with eight years in payments. I find where people give up and fix the step they give up on, with engineers and designers in the room from the first day.',
  experience: [
    {
      company: 'Lantern Labs',
      title: 'Senior Product Manager',
      location: 'Bengaluru',
      startYear: 2022,
      startMonth: 3,
      endYear: null,
      endMonth: null,
      isCurrent: true,
      highlights: [
        'Cut checkout drop-off from 31% to 22% in two quarters by rebuilding the UPI flow',
        'Grew repeat orders to ₹4.2 crore a month with saved addresses and one-tap payment',
        'Lead a team of 9 across product, design and engineering',
        'Set up weekly calls with shopkeepers, and wrote up each one for the whole company',
      ],
    },
    {
      company: 'Tidewater Example',
      title: 'Product Manager',
      location: 'Pune',
      startYear: 2019,
      startMonth: 6,
      endYear: 2022,
      endMonth: 2,
      isCurrent: false,
      highlights: [
        'Launched refunds to the original payment method; support tickets about refunds halved',
        'Moved 14,000 merchants to a new settlement report without a day of downtime',
        'Wrote the pricing page that the sales team still uses',
      ],
    },
    {
      company: 'Paper Boat Works',
      title: 'Business Analyst',
      location: 'Pune',
      startYear: 2016,
      startMonth: 7,
      endYear: 2019,
      endMonth: 5,
      isCurrent: false,
      highlights: [
        'Built the first dashboard of daily sales for 40 stores',
        'Trained store managers to read it',
      ],
    },
  ],
  education: [
    {
      institution: 'College of Example Engineering, Pune',
      degree: 'B.E.',
      fieldOfStudy: 'Computer Engineering',
      startYear: 2012,
      endYear: 2016,
    },
  ],
  skills: [
    'Payments',
    'UPI',
    'Product discovery',
    'SQL',
    'A/B testing',
    'Figma',
    'Roadmaps',
    'Hindi',
  ],
};
