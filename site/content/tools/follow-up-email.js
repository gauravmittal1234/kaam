import { readDay, sayFullDay } from '../../logic/notice.mjs';
import { mailLink, sendDay, SITUATIONS, writeFollowUp } from '../../logic/followup.mjs';
import { announcer, byId, complain, putWords, todayHere } from '../../logic/form.mjs';

const tell = announcer(byId('said'), 1400);
// The words asked for depend on what happened, so that the sentence they go into stays true.
const topics = {
  interviewed: ['One thing you talked about (optional)', 'the monthly stock report', 'It goes after "I enjoyed talking about", so start with a small letter.'],
  applied: ['Work you have done that is close to this role (optional)', 'sales reports for store teams', 'It goes after "I have worked on", so start with a small letter.'],
  promised: ['One thing you talked about (optional)', 'the new stores in Nagpur', 'It goes after "after we spoke about", so start with a small letter.'],
  offer: ['Work you will do there (optional)', 'the billing project', 'It goes after "looking forward to working on", so start with a small letter.'],
  second: ['The part of the work you want most (optional)', 'store reports', 'It goes after "mainly for the work on", so start with a small letter.'],
};
const work = () => {
  const situation = byId('situation').value, s = SITUATIONS[situation];
  byId('dateL').textContent = s.date;
  const [label, example, hint] = topics[situation];
  byId('topicL').textContent = label; byId('topic').placeholder = example; byId('topicH').textContent = hint;
  byId('companyF').hidden = !['applied', 'second'].includes(situation);
  byId('deadlineF').hidden = !byId('other').checked;
  const typed = byId('date').value, date = readDay(typed), today = todayHere();
  const early = date && date > today;
  complain(byId('date'), early ? (situation === 'promised' || situation === 'offer' ? 'This date has not passed yet. Wait for it.' : 'This date is in the future. Check it.') : '');
  const mail = writeFollowUp({ situation, theirName: byId('their').value, yourName: byId('me').value, role: byId('role').value, company: byId('company').value, date, topic: byId('topic').value, otherOffer: byId('other').checked, otherDeadline: byId('deadline').value });
  putWords(byId('f-interviewed-s'), mail.subject);
  putWords(byId('f-interviewed-b'), mail.body);
  byId('open').href = mailLink(mail);
  if (!date) byId('send').textContent = 'Add the date to see which day to send it.';
  else {
    const day = sendDay(mail.sendOn, today), late = +day !== +mail.sendOn;
    byId('send').textContent = +day === +today ? `You can send it today. The usual wait is ${mail.why.replace(/^(\w+ working days?) .*/, '$1')}.`
      : late ? `The usual wait is over. Send it on ${sayFullDay(day)}, the next working day.`
      : `Send it on ${sayFullDay(day)}: ${mail.why}. We skip weekends, but not public holidays.`;
  }
  const gaps = (mail.subject + mail.body).match(/\[[^\]]+\]/g);
  tell(`Mail updated.${gaps ? ` Still to fill: ${[...new Set(gaps)].join(', ').replace(/[[\]]/g, '')}.` : ' Nothing left to fill.'} ${byId('send').textContent}`);
};
const form = document.querySelector('#follow form');
form.addEventListener('input', work);
form.addEventListener('submit', (e) => { e.preventDefault(); work(); });
addEventListener('pageshow', (e) => { if (e.persisted) work(); });
work();
