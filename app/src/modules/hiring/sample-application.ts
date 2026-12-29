import type { ApplicationDetail } from './applications';

/**
 * One made-up application, so that a new team can see what will arrive before anybody applies.
 * The person, the companies and the figures are invented, and every screen with it says so. It is
 * text in the code: nothing of it is ever in the database, in a count or in a list.
 */
export const SAMPLE_APPLICATION: Pick<
  ApplicationDetail,
  | 'candidateName'
  | 'emailSubject'
  | 'emailBody'
  | 'caseStudyTitle'
  | 'caseStudyBody'
  | 'resumeBody'
  | 'shared'
> & { roleTitle: string } = {
  candidateName: 'Asha Sample',
  roleTitle: 'Senior Product Manager, Checkout',
  shared: { noticeDays: 30, city: 'Bengaluru', isOpenToMove: false },
  emailSubject: 'One idea for your checkout',
  emailBody: `Hello,

Your post says small shops take payments through your checkout every day. I think the second sale can be much faster than the first.

At Lantern Labs I cut checkout drop-off from 31% to 22% in two quarters. I would like to try the same with you.

The case study says what I would do first.

Asha Sample`,
  caseStudyTitle: 'Let shops save a customer’s payment choice after the second sale',
  caseStudyBody: `What I noticed

Your post says small businesses take payments through this checkout every day. A customer who comes back has to choose how to pay all over again.

What I would do first

- Sit with ten shops in the first two weeks and write down each step a repeat customer takes.
- Test one change: after the second sale, offer the way of paying they used last time.
- Share the numbers every two weeks, and stop the test if fewer payments go through.

What I have done before

At Lantern Labs I cut checkout drop-off from 31% to 22% in two quarters.`,
  resumeBody: `Asha Sample
Senior Product Manager, payments and checkout · Bengaluru

Summary
Product manager for payments. I work from what shops say and what the numbers show.

Experience
Product Manager — Lantern Labs (fictional) · Jun 2021 to now
• Cut checkout drop-off from 31% to 22% in two quarters.
• Ran the pricing test that moved annual plans from 18% to 27% of new sign-ups.

Skills
SQL, Payments, Experiments`,
};
