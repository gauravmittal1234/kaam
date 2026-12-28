// "Your search in one picture": four counts to a flow chart. No average is used anywhere: we have none for India.
export const STEPS = ['applied', 'replied', 'interviews', 'offers'];
export const MOST = 9999;
const count = (n, one, many) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

/**
 * Reads the four boxes. `faults` has a kind word for each box that cannot be right, and `fix` the number that
 * would make it possible: one offer needs one interview, and one interview needs one reply.
 */
export function readCounts(typed) {
  const n = {}, faults = {};
  for (const step of STEPS) {
    const text = String(typed[step] ?? '').trim().replaceAll(',', '');
    if (text === '') { n[step] = step === 'applied' ? null : 0; if (step === 'applied') faults[step] = { say: 'Type how many jobs you applied to.' }; }
    else if (!/^\d+$/.test(text)) { n[step] = null; faults[step] = { say: 'Type a whole number, like 12.' }; }
    else if (+text > MOST) { n[step] = null; faults[step] = { say: 'The picture has room for up to 9,999.' }; }
    else n[step] = +text;
  }
  if (Object.keys(faults).length) return { faults };
  if (n.applied === 0) return { faults: { applied: { say: 'Start with one application, then come back.' } } };
  const need = (step, least, words) => { if (!faults[step] && n[step] < least) faults[step] = { say: words, fix: least }; };
  if (n.offers > n.interviews) need('interviews', n.offers, `Each offer comes after an interview, so this is at least ${n.offers}. Count companies, not rounds.`);
  if (n.interviews > n.replied) need('replied', n.interviews, `Each interview begins with a reply, so this is at least ${n.interviews}. Count companies, not mails.`);
  if (n.replied > n.applied) need('applied', n.replied, `You cannot hear from more companies than you wrote to. Count those who found you too, so this is at least ${n.replied}.`);
  return Object.keys(faults).length ? { faults } : { counts: n, faults };
}

/** Where people fell out: nobody replied, a reply but no interview, an interview but no offer. */
export const lost = (c) => ({ reply: c.applied - c.replied, interview: c.replied - c.interviews, offer: c.interviews - c.offers });

/** One honest line about the weak step, from these numbers alone, and where to go next. */
export function weakStep(c) {
  const l = lost(c), won = c.offers > 0 ? (c.offers === 1 ? 'You have an offer, and one is enough. ' : `You have ${count(c.offers, 'offer', 'offers')}. `) : '';
  if (c.applied < 10 && !c.offers) return { step: null, say: `${count(c.applied, 'application is', 'applications are')} too few to name a weak step. Come back at ten.` };
  if (c.replied === 0) return { step: 'reply', say: `No replies from ${count(c.applied, 'application', 'applications')}. Change what you send before you send more.` };
  // With an offer in hand the interviews did their work, unless there were a great many of them.
  const tries = [['reply', c.applied, l.reply, 10], ['interview', c.replied, l.interview, 4], ['offer', c.interviews, l.offer, c.offers ? 10 : 4]]
    .filter(([, of, gone, least]) => of >= least && gone > 0)
    .map(([step, of, gone]) => ({ step, of, gone, share: gone / of }));
  const worst = tries.sort((a, b) => b.share - a.share)[0];
  if (!worst) return { step: null, say: won ? `${won}No step stands out as the weak one.` : 'No step stands out as the weak one yet.' };
  const { step, of, gone } = worst, all = gone === of ? 'none' : gone.toLocaleString('en-IN');
  const fact = {
    reply: `${gone.toLocaleString('en-IN')} of ${count(of, 'application', 'applications')} got no reply.`,
    interview: `${all} of the ${count(of, 'reply', 'replies')} ${gone === of ? 'led' : 'did not lead'} to an interview.`,
    offer: `${all} of the ${count(of, 'interview', 'interviews')} ${gone === of ? 'led' : 'did not lead'} to an offer.`,
  }[step];
  if (won) return { step, say: `${won}If you search again, look at ${{ reply: 'the first step', interview: 'what comes after the reply', offer: 'the interview' }[step]}: ${fact}` };
  return { step, say: {
    reply: `The weak step is the first one: ${fact} Send fewer, and make each one about that job.`,
    interview: `The weak step comes after the reply: ${fact} Look at what you write back, and how soon.`,
    offer: `The weak step is the interview: ${fact} Practise the questions you found hardest.`,
  }[step] };
}

/** The words under the picture's title, and for people who cannot see it. */
export const inShort = (c, time = '') => `${c.offers ? `${count(c.offers, 'offer', 'offers')} from ${count(c.applied, 'application', 'applications')}` : `${count(c.applied, 'application', 'applications')} so far`}${time ? `, ${time}` : ''}`;
export const inWordsOf = (c) => { const l = lost(c); return `Flow chart. ${count(c.applied, 'application', 'applications')}: ${count(c.replied, 'reply', 'replies')}, ${l.reply.toLocaleString('en-IN')} with no reply. ${count(c.interviews, 'interview', 'interviews')}, ${l.interview.toLocaleString('en-IN')} with a reply and no interview. ${count(c.offers, 'offer', 'offers')}, ${l.offer.toLocaleString('en-IN')} interviewed with no offer.`; };

/**
 * Where everything stands in a picture `size` wide and high. Widths are true to the counts; only a
 * count too thin to be seen is drawn at `thin`. Plain numbers, so the drawing can be tested without a screen.
 */
export const PICTURE = { size: 1080, top: 372, tall: 470, bar: 22, gap: 40, thin: 5, columns: [64, 330, 596, 846] };
export function layOut(c, p = PICTURE) {
  const l = lost(c), unit = p.tall / c.applied, tallOf = (n) => n === 0 ? 0 : Math.max(p.thin, n * unit);
  const kept = [c.applied, c.replied, c.interviews, c.offers], gone = [l.reply, l.interview, l.offer], bars = [], flows = [];
  const names = [['Applied', 'Applied'], ['Reply', 'Replies'], ['Interview', 'Interviews'], ['Offer', 'Offers']], out = ['No reply', 'No interview', 'No offer'];
  kept.forEach((n, i) => bars.push({ kind: i === 3 ? 'offer' : 'kept', n, name: names[i][n === 1 ? 0 : 1], x: p.columns[i], y: p.top, h: tallOf(n) }));
  gone.forEach((n, i) => {
    const from = bars[i], next = kept[i + 1], x = p.columns[i + 1], thick = tallOf(n), start = from.x + p.bar;
    if (next > 0) flows.push({ kind: i === 2 ? 'offer' : 'kept', x1: start, y1: p.top, h1: Math.min(from.h, next * unit), x2: x, y2: p.top, h2: tallOf(next) });
    if (n === 0) return;
    const y = p.top + tallOf(next) + (next ? p.gap : p.gap / 2);
    bars.push({ kind: 'lost', n, name: out[i], x, y, h: thick });
    flows.push({ kind: 'lost', x1: start, y1: p.top + (from.h * next) / kept[i], h1: (from.h * n) / kept[i], x2: x, y2: y, h2: thick });
  });
  return { bars, flows };
}
