import fixtures from '../../e2e/fixtures/llm.json';
import { studyDraftSchema, type StudyDraft } from '@/modules/study';

/** Case studies for three kinds of work. Every person, company and number here is made up. */

/** The one the fake AI answers with, for the sample person and Tidewater Pay. */
export const PRODUCT_STUDY: StudyDraft = studyDraftSchema.parse(fixtures['pitch.write'].caseStudy);

export const SALES_STUDY: StudyDraft = {
  title: 'Win coaching classes one street at a time',
  inShort: {
    problem:
      'Coaching classes collect fees every month from the same parents, and may still do it by cash and message because nobody has shown them another way.',
    proposal:
      'I would open one neighbourhood at a time, starting where classes sit side by side and owners copy each other.',
    firstResult:
      'By week 6, a first group of classes on one street that collect a full month of fees through you.',
  },
  problem: {
    headline: 'The owner is teaching when the seller calls',
    paragraphs: [
      'Picture a maths teacher with evening batches. Fees come due in the first week, some parents pay in cash, some by transfer, and the teacher checks a notebook at night. A call at five in the afternoon reaches somebody who is standing in front of a class.',
      'So the sale could be lost to timing and trust and not to price. A demonstration on a screen may matter less than the class next door saying that it works.',
    ],
    facts: [
      'In November 2026 Tidewater Pay opened recurring payments to coaching classes and gyms in Tier 2 cities.',
      'Merchants on the Tidewater Pay forum ask for a way to retry a failed mandate without calling the customer.',
    ],
    whoFeelsIt: 'The owner who chases fees at night, and the seller whose calls go unanswered.',
    mayCost:
      'A new product that is known to few of the people it was made for, and sellers who spend their best hours on the wrong time of day.',
  },
  whyThis: {
    headline: 'A new segment needs its first ten believers',
    text: 'Whoever sells into a new segment has to choose where the first proof comes from. Coaching classes sit close together, share parents and talk to each other, so one happy owner could open the next door. That makes the second sale cheaper than the first.',
  },
  whyMe: {
    headline: 'I have opened cold streets before',
    proofs: [
      {
        did: 'At Copper Kite Software, I opened 3 cities and signed 210 clinics in one year.',
        figure: '210 clinics',
        helpsHere:
          'I would use the same way of working: one street, one story, then the next street.',
      },
      {
        did: 'At Copper Kite Software, I cut the time from first visit to signature from 41 days to 19 days.',
        figure: '41 days to 19 days',
        helpsHere:
          'I would bring the short first visit that asks for one small yes and not for a contract.',
      },
    ],
  },
  options: {
    headline: 'Dense streets first, chains later',
    items: [
      {
        name: 'Streets full of small classes',
        what: 'Walk one neighbourhood where many classes sit together and win the owner others listen to.',
        gives: 'A quick yes or no from the person who decides.',
        costs: 'Many small deals and a lot of walking.',
        why: 'It gives stories and names fast, and those sell the next street.',
        isPicked: true,
      },
      {
        name: 'Chains with many branches',
        what: 'Sell to a head office that decides for every branch.',
        gives: 'One signature that brings many classes.',
        costs: 'A long sale with a finance team, a legal team and a pilot.',
        why: 'Better once there are owners who will take a call from the chain.',
        isPicked: false,
      },
      {
        name: 'Sellers of class software',
        what: 'Work with the people who already sell timetables and attendance tools.',
        gives: 'Reach without more sellers.',
        costs: 'Shared income and less say in how the product is explained.',
        why: 'Worth opening in the second quarter, with numbers from the first.',
        isPicked: false,
      },
    ],
  },
  plan: {
    headline: 'Ninety days to a way of selling others can copy',
    phases: [
      {
        fromWeek: 1,
        toWeek: 3,
        name: 'Learn the evening',
        actions: [
          'Visit twenty classes before the first batch and ask how last month’s fees came in.',
          'Write the first conversation as five questions and drop the ones that lead nowhere.',
          'Choose the street with the most owners who know each other.',
        ],
        byThen: 'One street, one opening line and a list of owners with their due dates.',
      },
      {
        fromWeek: 4,
        toWeek: 7,
        name: 'Win the first street',
        actions: [
          'Set up the first owner in person and sit beside them on the day fees are due.',
          'Ask each happy owner for two names on the same street.',
          'Note every no with its reason and take the list to the product team weekly.',
        ],
        byThen: 'A group of classes that has collected a full month of fees and will take a call.',
      },
      {
        fromWeek: 8,
        toWeek: 13,
        name: 'Repeat and write down',
        actions: [
          'Open two more streets with the same conversation and compare what changes.',
          'Hand the way of selling to one other seller and go along on their first visits.',
          'Agree on which kind of class not to call.',
        ],
        byThen: 'A one-page guide that another seller has used to win a class without me.',
      },
    ],
  },
  firstWeek: [
    'Go along with two sellers and only listen.',
    'Visit five classes before four in the afternoon.',
    'Call three owners who said no and ask what they use instead.',
    'Sit with support for an hour and hear what new classes ask first.',
  ],
  measures: {
    headline: 'Fees collected, not contracts signed',
    items: [
      {
        kind: 'main',
        name: 'Classes that collect a full month',
        counts: 'Classes whose parents paid one whole month through the product.',
        where: 'Payments database',
        often: 'Every Monday',
      },
      {
        kind: 'supporting',
        name: 'Talks with the owner',
        counts: 'First conversations with the person who decides, for each selling day.',
        where: 'Sales records',
        often: 'Every Friday',
      },
      {
        kind: 'guard',
        name: 'Classes that stop',
        counts: 'Classes that signed and collected nothing in their second month.',
        where: 'Payments database',
        often: 'Once a month',
      },
    ],
  },
  risks: [
    {
      risk: 'Parents might not trust a new way to pay fees.',
      answer:
        'I would give the owner a printed note for parents and be there on the first due date.',
    },
    {
      risk: 'Owners could sign to be polite and never start.',
      answer: 'I would count a class only when a month of fees has come in.',
    },
  ],
  needs: [
    'Two hours a week with someone from product.',
    'A short list of classes that already use you.',
    'A way to set up a class on a phone, on the spot.',
  ],
  impact: {
    headline: 'The next street sells itself',
    text: 'Owners would spend the first week of the month teaching and not counting. You would have names, words and a route that a new seller could follow from the first day.',
  },
  questions: [
    'Which classes joined first, and who told them about you?',
    'Where do classes stop between signing and their first payment?',
  ],
};

export const ENGINEERING_STUDY: StudyDraft = {
  title: 'Make every failed payment safe to try again',
  inShort: {
    problem:
      'When a payment times out, a shop may not know whether the money moved, and a second try could charge a customer twice.',
    proposal:
      'I would give every payment one key that makes a repeat harmless, and put retries behind it.',
    firstResult:
      'By week 5, a replay of real timeouts in a test system in which no order is charged twice.',
  },
  problem: {
    headline: 'A timeout is an answer nobody can read',
    paragraphs: [
      'Think of the moment when the bank is slow and the checkout gives up waiting. The customer presses the button again. From outside I cannot tell what happens next, and that is the point: neither may the shop.',
    ],
    facts: ['We build checkout and billing for small merchants.'],
    whoFeelsIt: 'The customer who sees two messages from the bank, and the engineer on call.',
    mayCost:
      'Refunds, support calls at night, and changes to the payment path that nobody dares to make.',
  },
  whyThis: {
    headline: 'Safe retries make every later change cheaper',
    text: 'Whoever owns the payment path has to make it safe to touch before making it fast. A repeat that does no harm is the base for retries, for moving traffic between banks and for shipping on an ordinary afternoon.',
  },
  whyMe: {
    headline: 'I have repaired a path like this under load',
    proofs: [
      {
        did: 'At Paper Lantern Systems, I brought duplicate charges down from 1 in 900 orders to 1 in 60,000.',
        figure: '1 in 900 orders to 1 in 60,000',
        helpsHere:
          'I would begin from the failure list I would have wanted then: timeouts, late answers and answers that come twice.',
      },
    ],
  },
  options: {
    headline: 'One key for each payment, at the edge',
    items: [
      {
        name: 'A key for every payment',
        what: 'The checkout makes one key for each payment and the payment service refuses to act on it twice.',
        gives: 'Repeats that are harmless wherever they come from.',
        costs: 'A small store that has to be fast and never lose a write.',
        why: 'It fixes the cause and can be added one route at a time.',
        isPicked: true,
      },
      {
        name: 'A nightly clean-up',
        what: 'A job compares orders with bank records and refunds what was charged twice.',
        gives: 'Quick to build and easy to reason about.',
        costs: 'The customer waits a day and support still takes the call.',
        why: 'Useful as a net underneath, not as the fix.',
        isPicked: false,
      },
    ],
  },
  plan: {
    headline: 'Measure, build beside, then move traffic in steps',
    phases: [
      {
        fromWeek: 1,
        toWeek: 2,
        name: 'Reproduce it',
        actions: [
          'Replay timeouts in a test system and write down each way it can end.',
          'Add a trace that follows one payment from the button to the bank.',
        ],
        byThen: 'A failing test for each way a payment can be charged twice.',
      },
      {
        fromWeek: 3,
        toWeek: 6,
        name: 'Build it beside',
        actions: [
          'Add the key and its store behind a switch, off for everybody.',
          'Run it in shadow and compare its answer with the live one.',
        ],
        byThen: 'A week of shadow traffic with every difference explained.',
      },
      {
        fromWeek: 7,
        toWeek: 10,
        name: 'Move traffic',
        actions: [
          'Turn it on for one quiet route, then widen it route by route.',
          'Practise the way back with the on-call team before each step.',
        ],
        byThen: 'Every route behind the key, and a runbook that two other people have used.',
      },
    ],
  },
  firstWeek: [
    'Read the last ten incident notes about payments.',
    'Follow one payment through the code with the engineer who knows it best.',
    'Ship one small fix to learn how a change goes out.',
  ],
  measures: {
    headline: 'Count double charges, guard the wait',
    items: [
      {
        kind: 'main',
        name: 'Orders charged twice',
        counts: 'Orders with more than one successful charge, out of all paid orders.',
        where: 'Payments database',
        often: 'Every day',
      },
      {
        kind: 'guard',
        name: 'Slowest payments',
        counts: 'The time that the slowest hundredth of payments take.',
        where: 'Request traces',
        often: 'At every step of the rollout',
      },
    ],
  },
  risks: [
    {
      risk: 'The key store could go down and take payments with it.',
      answer:
        'I would decide with the team, before launch, when to let a payment through without it.',
    },
  ],
  needs: ['A test system that can play a slow bank.', 'A second engineer to review every step.'],
  impact: {
    headline: 'A slow bank becomes a quiet afternoon',
    text: 'Customers would press the button twice and pay once. The team could change the payment path in small steps and sleep through a slow bank.',
  },
  questions: ['What happens today when the bank answers after the checkout has given up?'],
};
