// Follow-up mails with fixed sentences. No AI: the same answers always give the same mail.
import { addWorkingDays, readDay, sayDay, toWeekday, WEEKDAYS } from './notice.mjs';

export const SITUATIONS = {
  interviewed: { label: 'I had an interview and have heard nothing', date: 'Date of the interview', wait: 5, why: 'five working days after the interview' },
  applied: { label: 'I applied and have heard nothing', date: 'Date you applied', wait: 7, why: 'seven working days after you applied' },
  promised: { label: 'HR gave me a date and it has passed', date: 'Date they gave you', wait: 1, why: 'one working day after the date they gave' },
  offer: { label: 'They said an offer letter is coming', date: 'Date they said it would come', wait: 1, why: 'one working day after the date they gave' },
  second: { label: 'My first follow-up got no reply', date: 'Date of your first follow-up', wait: 5, why: 'five working days after your first follow-up' },
};

const day = (d) => `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${sayDay(d).split(' ')[1]}`;
const clean = (text, most = 80) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
const article = (words) => words.replace(/^(about|on)\s+/i, '').replace(/[.!?,;:]+$/, '');

/** Gives { subject, body, sendOn, why }. Missing answers become [gaps in brackets], so nothing false is ever said. */
export function writeFollowUp({ situation, theirName, yourName, role, company, date, topic, otherOffer = false, otherDeadline }) {
  const s = SITUATIONS[situation] ?? SITUATIONS.interviewed;
  const on = date instanceof Date ? date : readDay(date);
  const deadline = otherDeadline instanceof Date ? otherDeadline : readDay(otherDeadline);
  const who = clean(theirName) || '[name]';
  const me = clean(yourName) || '[Your name]';
  const job = clean(role) || '[role]';
  const place = clean(company);
  const at = place ? ` at ${place}` : '';
  const when = on ? day(on) : '[date]';
  const about = article(clean(topic, 120));
  const subject = {
    interviewed: `${job} interview, ${on ? `${on.getUTCDate()} ${sayDay(on).split(' ')[1]}` : '[date]'}: any update?`,
    applied: `My application for ${job}`,
    promised: `${job}: checking on the decision`,
    offer: `${job}: checking on the offer letter`,
    second: `${job}: one last check`,
  }[situation] ?? `${job}: any update?`;
  const open = {
    interviewed: `Thank you for the ${job} interview on ${when}.${about ? ` I enjoyed talking about ${about}.` : ''} I am still keen on the role.`,
    applied: `I applied for the ${job} role${at} on ${when}.${about ? ` I have worked on ${about}, which is close to this role.` : ''} I am still interested.`,
    promised: `You had said I would hear about the ${job} role by ${when}, so I am checking in.${about ? ` I am still keen, more so after we spoke about ${about}.` : ' I am still keen on it.'}`,
    offer: `You had said the offer letter for the ${job} role would come by ${when}. I have not received it yet.${about ? ` I am looking forward to working on ${about}.` : ''}`,
    second: `I wrote on ${when} about the ${job} role${at}.${about ? ` I am still interested, mainly for the work on ${about}.` : ' I am still interested.'}`,
  }[SITUATIONS[situation] ? situation : 'interviewed'];
  const hurry = otherOffer
    ? `I also have another offer and must reply ${deadline ? `by ${day(deadline)}` : 'by [date]'}. I would like to hear from you first.`
    : '';
  const ask = {
    interviewed: 'Is there any update, or a date by which I should expect one?',
    applied: 'Is the role still open? I can send anything else you need.',
    promised: 'Is there a new date I should keep in mind?',
    offer: 'Is anything pending from my side, or is there a new date?',
    second: 'If the role is filled or on hold, a one-line reply is enough and I will close it at my end.',
  }[SITUATIONS[situation] ? situation : 'interviewed'];
  return {
    subject,
    body: [`Hi ${who},`, open, hurry, ask, `Thank you,\n${me}`].filter(Boolean).join('\n\n'),
    sendOn: on ? addWorkingDays(on, s.wait) : null,
    why: s.why,
  };
}
export const wordCount = (text) => text.split(/\s+/).filter(Boolean).length;
/** The suggested day, or the next working day from today when that has passed. */
export const sendDay = (suggested, today) => (suggested > today ? suggested : toWeekday(today));
export const mailLink = ({ subject, body }) => `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;
