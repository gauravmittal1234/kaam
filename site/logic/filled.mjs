// What a tool page shows without scripts: worked tables and finished samples, made by the same code
// the tool runs. Run: node site/logic/filled.mjs   (writes filled.json; a test fails when it is out of date)
import { writeFileSync } from 'node:fs';
import { rupees } from './money.mjs';
import { confirmMail, noticeEnds, readDay, sayDay, WEEKDAYS } from './notice.mjs';
import { eachPf } from './salary.mjs';
import { SITUATIONS, writeFollowUp } from './followup.mjs';

const lakh = 100000;
// The year is left out: the words above the table say 5 January 2027, and every date here falls in it.
const short = (day) => `${WEEKDAYS[day.getUTCDay()].slice(0, 3)}, ${sayDay(day).replace(/ \d{4}$/, '')}`;
const resigned = readDay('2027-01-05');
const standard = (ctc) => eachPf({ ctc, professionalTax: 2500 });

export function filled() {
  return {
    salary: [6, 8, 10, 12, 15, 20, 25].map((n) => { const p = standard(n * lakh); return [`₹${n} lakh`, rupees(p.limit.month), rupees(p.full.month), rupees(p.limit.tax.total)]; }),
    breakdown: (({ limit: p }) => [['CTC', p.ctc], ['Employer PF', -p.employerPf], ['Gratuity', -p.gratuity], ['Gross pay', p.gross], ['Your PF', -p.employeePf], ['Professional tax', -p.professionalTax], ['Income tax', -p.tax.total], ['In-hand', p.year]]
      .map(([name, year]) => [name, rupees(year / 12), rupees(year)]))(standard(15 * lakh)),
    inHand: Object.fromEntries([6, 8, 10, 12, 15, 20].map((n) => [n, rupees(standard(n * lakh).limit.month)])),
    notice: [['15 days', 15, 'days'], ['30 days', 30, 'days'], ['45 days', 45, 'days'], ['60 days', 60, 'days'], ['90 days', 90, 'days'], ['1 month', 1, 'months'], ['2 months', 2, 'months'], ['3 months', 3, 'months']]
      .map(([name, length, unit]) => [name, short(noticeEnds(resigned, { length, unit })), short(noticeEnds(resigned, { length, unit }, true))]),
    noticeMail: confirmMail({ resigned, lastDay: noticeEnds(resigned, { length: 60, unit: 'days' }), length: 60, unit: 'days' }),
    followUps: Object.fromEntries(Object.entries(SITUATIONS).map(([situation, s]) => {
      const topic = { interviewed: 'the monthly stock report', applied: 'sales reports for store teams', promised: '', offer: '', second: 'store reports' }[situation];
      const { subject, body } = writeFollowUp({ situation, theirName: 'Neha', yourName: 'Rohit Verma', role: 'Business Analyst', company: situation === 'interviewed' ? '' : 'Sample Retail', date: '2027-01-05', topic, otherOffer: situation === 'offer', otherDeadline: '2027-01-15' });
      return [situation, { label: s.label, subject, body }];
    })),
  };
}
const text = () => JSON.stringify(filled(), null, 1) + '\n';
if (process.argv[1] && import.meta.url.endsWith('/filled.mjs') && process.argv[1].endsWith('filled.mjs')) writeFileSync(new URL('filled.json', import.meta.url), text());
export { text };
