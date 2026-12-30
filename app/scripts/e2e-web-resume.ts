import { previewResumeHtml } from '@/modules/resumes/public-html';
import type { ResumeDocument } from '@/modules/resumes/types';
import { lookOf } from '@/modules/resumes/web-resume/designs';

/**
 * For the browser tests only: writes one web resume of an invented person as a page, in the design
 * asked for. It reads no database.
 *
 *   tsx scripts/e2e-web-resume.ts <design>
 */
const PERSON: ResumeDocument = {
  name: 'Priya Joshi',
  headline: 'Operations manager, shops',
  contact: [{ kind: 'email', text: 'priya@example.test', href: 'mailto:priya@example.test' }],
  sections: [
    {
      kind: 'summary',
      title: 'Summary',
      paragraphs: ['Results-driven manager with 5+ years of experience in shops.'],
    },
    {
      kind: 'experience',
      title: 'Experience',
      jobs: [
        {
          title: 'Operations Manager',
          company: 'Kestrel Shops',
          location: 'Pune',
          dates: 'Jan 2022 to Dec 2025',
          points: [
            'Cut the wait at the counter from 9 minutes to 4 minutes',
            'Opened 14 shops in 3 cities',
            'Raised repeat orders by 18% in one year',
            'Led a team of 60 people',
          ],
        },
        {
          title: 'Shop Manager',
          company: 'Bluebasket',
          location: 'Pune',
          dates: 'Jan 2019 to Dec 2021',
          points: [
            'Wrote the rota for the week',
            'Brought waste down from 12% to 7%',
            'Trained 25 new people',
          ],
        },
        {
          title: 'Assistant',
          company: 'Northwind',
          location: 'Pune',
          dates: 'Jan 2018 to Dec 2018',
          points: ['Counted the stock every evening', 'Served 200 customers a day', 'Ran the till'],
        },
      ],
    },
    { kind: 'skills', title: 'Skills', skills: ['Rota', 'Stock', 'Till'] },
  ],
};

process.stdout.write(previewResumeHtml(PERSON, lookOf(process.argv[2] ?? ''), { nonce: null }));
