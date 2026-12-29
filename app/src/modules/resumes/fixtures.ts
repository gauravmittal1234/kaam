import { DEFAULT_SETTINGS, NO_SPECIAL, type ResumeSettings, type ResumeSource } from './types';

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

/** The same person with every part filled in, so that each template has its own things to show. */
export const ASHA_FULL: ResumeSettings = {
  ...DEFAULT_SETTINGS,
  contact: {
    email: 'asha@candidates.example',
    phone: '+91 98765 43210',
    city: null,
    links: ['https://www.linkedin.com/in/asha-sample', 'https://asha.example'],
  },
  extras: {
    projects: [
      {
        title: 'Pay later, honestly',
        dates: '2024',
        points: ['A guide for small shops on what credit at checkout costs, read by 3,000 owners'],
        link: 'https://asha.example/pay-later',
      },
      {
        title: 'Receipts for everyone',
        dates: '2023',
        points: ['Free tool that turns a UPI message into a tax receipt', 'Used by 1,200 shops'],
        link: '',
      },
    ],
    achievements: ['Best product launch, Lantern Labs, 2023', 'Speaker, Example Product Day, 2024'],
    certificates: ['Certified Scrum Product Owner, 2021', 'Data analysis with SQL, 2020'],
    languages: ['English, fluent', 'Hindi, native', 'Marathi, basic'],
    marks: [],
  },
  special: {
    ...NO_SPECIAL,
    next: 'I want to lead payments for a company whose customers are small shops.',
    responsibilities: [
      'Mentor, women in product circle, Pune, 2021 to now',
      'Placement coordinator for 120 students, 2015',
    ],
    publications: [
      'Sample A., Rao K. Why buyers leave at the last step. Example Journal of Payments, 12(3), 2023.',
      'Sample A. Settlement reports that people read. Example Conference on Design, 2021.',
    ],
    teaching: ['Guest lecturer, product basics, College of Example Engineering, 2022 to 2024'],
    research: 'How people decide whether to trust a payment screen, and what makes them stop.',
    clients: ['Lantern Labs', 'Tidewater Example', 'Paper Boat Works', 'Example Bank'],
    schooling: [
      { exam: 'Class 12, science', board: 'Example State Board', year: '2012', marks: '91.2%' },
      { exam: 'Class 10', board: 'Example State Board', year: '2010', marks: '94%' },
    ],
    licences: [
      {
        name: 'Registered nurse',
        number: 'EX-10442',
        issuer: 'Example Nursing Council',
        until: 'March 2028',
      },
      {
        name: 'Basic life support',
        number: 'BLS-2291',
        issuer: 'Example Heart Association',
        until: 'June 2027',
      },
    ],
    service: [
      {
        was: 'Company commander, 120 soldiers',
        means: 'Head of a 120-person operation with its own budget and hiring',
      },
      { was: 'Quartermaster', means: 'Stock, transport and buying for a site of 800 people' },
    ],
    stories: [
      {
        title: 'The checkout nobody finished',
        problem: 'Three in ten buyers left at the payment step, and no team owned the step.',
        action:
          'I sat with 20 buyers, cut the form from nine fields to three and rebuilt the UPI flow with two engineers.',
        result: 'Drop-off fell from 31% to 22% in two quarters.',
      },
      {
        title: 'Refunds that came back to the right place',
        problem: 'Refunds went to a wallet, and buyers called support to ask where the money was.',
        action: 'I agreed a new flow with the bank and sent each refund to the way it was paid.',
        result: 'Calls about refunds halved.',
      },
    ],
    targets: [
      { period: '2024 to 2025', goal: '₹40 lakh', got: '₹46 lakh', note: 'First in a team of 12' },
      { period: '2023 to 2024', goal: '₹32 lakh', got: '₹33 lakh', note: '' },
      { period: '2022 to 2023', goal: '₹25 lakh', got: '₹21 lakh', note: 'New region' },
    ],
    pause: { dates: '2021 to 2022', reason: 'Caring for a parent', points: ['SQL course, 2022'] },
    personal: {
      nationality: 'Indian',
      born: '14 May 1994',
      visa: 'Can join on an employment visa',
      driving: 'Indian, light vehicle',
    },
    letter: {
      to: 'Ms Example',
      body: 'I have used your shop app every week for a year, and I give up at the same place each time: the address page.\n\nAt Lantern Labs I had the same problem on my desk. We cut the page to three fields and drop-off fell from 31% to 22% in two quarters.\n\nI would like to do the same for your customers, and I have two ideas to show you.',
    },
  },
};
/** Every line repeated until the resume is two pages or more, as a long career is. */
export const ASHA_LONG: ResumeSource = {
  ...ASHA,
  experience: [
    ...ASHA.experience,
    ...ASHA.experience.map((job, index) => ({
      ...job,
      company: `${job.company} Two`,
      title: `Associate ${job.title}`,
      isCurrent: false,
      startYear: 2013 - index,
      startMonth: 1,
      endYear: 2014 - index,
      endMonth: 6,
      highlights: [
        ...job.highlights,
        'Wrote the guide that new people in the team read in their first week',
      ],
    })),
  ],
};
/** Almost nothing: one job without a line under it. */
export const ASHA_THIN: ResumeSource = {
  fullName: 'Asha Sample',
  headline: 'Shop assistant',
  location: 'Pune',
  summary: null,
  experience: [
    {
      company: 'Paper Boat Works',
      title: 'Shop assistant',
      location: 'Pune',
      startYear: 2023,
      startMonth: 7,
      endYear: null,
      endMonth: null,
      isCurrent: true,
      highlights: ['Served 60 customers a day and closed the till'],
    },
  ],
  education: [
    {
      institution: 'Example Higher Secondary School',
      degree: 'Class 12',
      fieldOfStudy: null,
      startYear: 2021,
      endYear: 2023,
    },
  ],
  skills: ['Hindi', 'Billing', 'MS Excel'],
};
