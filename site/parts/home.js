(() => {
// Rupees the Indian way: 12,34,567. Shared by the pages and by the build.
function groupIndian(n) {
  const whole = Math.round(Math.abs(n)).toString();
  const last = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return (Math.round(n) < 0 ? '-' : '') + (rest ? rest + ',' : '') + last;
}
function rupees(n) {
  const text = groupIndian(n);
  return text.startsWith('-') ? '-₹' + text.slice(1) : '₹' + text;
}
/** "₹12 lakh", "₹1.5 crore": the way people say it. */
function inWords(n) {
  const tidy = (x) => String(Math.round(x * 100) / 100);
  if (n >= 1e7) return `₹${tidy(n / 1e7)} crore`;
  if (n >= 1e5) return `₹${tidy(n / 1e5)} lakh`;
  return rupees(n);
}
/** Reads what a person types: "12,00,000", "₹ 12 lakh", "12.5L", "1.2 cr", "80k". Null when it is not an amount. */
function readRupees(text) {
  const m = String(text ?? '').trim().toLowerCase().replace(/[₹,\s]|rs\.?|inr/g, '')
    .match(/^(\d+(?:\.\d+)?|\.\d+)(lakhs?|lacs?|lpa|l|crores?|cr|k|thousand)?$/);
  if (!m) return null;
  const unit = m[2] || '';
  const times = unit.startsWith('l') ? 1e5 : unit.startsWith('c') ? 1e7 : unit ? 1e3 : 1;
  return Math.round(Number(m[1]) * times);
}
// CTC to in-hand pay for the tax year 2026-27, new tax regime, for a person living in India under
// the default regime with no income but salary. Sources are listed on the page.
const RULES = {
  year: '2026-27',
  // Income-tax Act 2025, section 202(1): the part of income up to `to` is taxed at `rate`.
  slabs: [[400000, 0], [800000, 0.05], [1200000, 0.1], [1600000, 0.15], [2000000, 0.2], [2400000, 0.25], [Infinity, 0.3]],
  standardDeduction: 75000, // section 19(1), serial 2
  rebateUpTo: 1200000, rebateMost: 60000, // section 156(2)
  surcharge: [[5000000, 0.1], [10000000, 0.15], [20000000, 0.25]], // above each limit
  cess: 0.04,
  pfRate: 0.12, pfWageLimit: 25000, pfWageLimitBefore: 15000, // the limit is a month's wages
  employerFundsUntaxed: 750000, // section 17(1)(h)
  gratuity: 15 / 26 / 12, // 15 days' wages a year, a month being 26 days: 4.81% of basic
};

const slabTax = (income) => {
  let tax = 0, from = 0;
  for (const [to, rate] of RULES.slabs) {
    if (income > from) tax += (Math.min(income, to) - from) * rate;
    from = to;
  }
  return tax;
};
const surchargeRate = (income) => RULES.surcharge.reduce((rate, [above, r]) => (income > above ? r : rate), 0);

/** Income tax for a year on taxable income, that is, after the standard deduction. */
function incomeTax(income) {
  income = Math.max(0, income);
  let tax = slabTax(income);
  let relief = 0;
  if (income <= RULES.rebateUpTo) relief = Math.min(tax, RULES.rebateMost);
  // Just above the limit, the tax is never more than the income above the limit.
  else relief = Math.max(0, tax - (income - RULES.rebateUpTo));
  tax -= relief;
  let surcharge = tax * surchargeRate(income);
  // The same idea at each surcharge limit.
  const limit = RULES.surcharge.map(([above]) => above).filter((above) => income > above).pop();
  if (limit) {
    const atLimit = slabTax(limit) * (1 + surchargeRate(limit));
    surcharge = Math.min(surcharge, Math.max(0, atLimit + (income - limit) - tax));
  }
  const cess = (tax + surcharge) * RULES.cess;
  return { relief, tax, surcharge, cess, total: tax + surcharge + cess };
}

/**
 * `pf`: 'limit' counts 12% of basic up to the wage limit, 'full' 12% of all of basic, 'none' no PF.
 * `basicShare` is a share of the fixed part of the CTC. Amounts are for a year unless the name says month.
 */
function inHand({ ctc, variable = 0, basicShare = 0.5, pf = 'limit', gratuityInCtc = true, professionalTax = 0 }, rules = RULES) {
  const fixed = ctc - variable;
  const basic = fixed * basicShare;
  const pfWages = pf === 'none' ? 0 : pf === 'full' ? basic : Math.min(basic, rules.pfWageLimit * 12);
  const employerPf = pfWages * rules.pfRate;
  const employeePf = employerPf;
  const gratuity = gratuityInCtc ? basic * rules.gratuity : 0;
  const gross = fixed - employerPf - gratuity;
  const taxedPf = Math.max(0, employerPf - rules.employerFundsUntaxed);
  // Professional tax is not taken off here: section 202(2) does not allow it in the new regime.
  const taxable = Math.max(0, gross + taxedPf - rules.standardDeduction);
  const taxableWithVariable = Math.max(0, gross + variable + taxedPf - rules.standardDeduction);
  const tax = incomeTax(taxable);
  const taxOnAll = incomeTax(taxableWithVariable);
  const year = gross - employeePf - professionalTax - tax.total;
  return {
    ctc, variable, fixed, basic, employerPf, employeePf, gratuity, gross, taxable, taxableWithVariable, tax, taxOnAll,
    professionalTax, year, month: year / 12,
    variableTax: taxOnAll.total - tax.total,
    variableAfterTax: variable - (taxOnAll.total - tax.total),
    basicMonth: basic / 12,
  };
}
const PF_CHOICES = ['limit', 'full', 'none'];
const eachPf = (offer) => Object.fromEntries(PF_CHOICES.map((pf) => [pf, inHand({ ...offer, pf })]));
// The facts of one sample: a person, a company and the idea between them. The build has the same list in
// pages.py, for the sample a visitor sees first; pages.test.mjs holds the two together.
function factsOf(data, work, company) {
  const p = data.people[work], c = data.companies[company], x = data.pitches[`${work}.${company}`];
  return {
    who: p.who, whoFirst: p.who.split(' ')[0], job: p.job, was0: p.was[0], was1: p.was[1],
    l0: p.lines[0], l1: p.lines[1], l2: p.lines[2], fact: p.lines[x.line], skills: p.skills, cut: p.cut,
    company: c.name, letter: c.name[0], what: c.what, to: c.to, toFirst: c.to.split(' ')[0],
    role: x.role, post: x.post, title: x.title, titleLow: x.title[0].toLowerCase() + x.title.slice(1), noticed: x.noticed, first: x.first, before: x.before,
    o1: x.opts[0][0], o1w: x.opts[0][1], o2: x.opts[1][0], o2w: x.opts[1][1], pick: x.pick[0], why: x.pick[1],
    p1: x.plan[0], p2: x.plan[1], p3: x.plan[2], measure: x.measure, guard: x.guard, q: x.q, line: x.line,
  };
}
/** The count of open jobs on the first page. Figures older than this are not shown: see site/logic/jobs.sql. */
const KEEP_DAYS = 21;
/** Whole days since the day of the count, "2026-12-30". A day that cannot be read is old. */
const isOld = (counted, now = Date.now()) => !(Math.floor((now - Date.parse(`${counted}T00:00:00+05:30`)) / 864e5) <= KEEP_DAYS);
/* The first page. Everything it shows is on the page without it. $, $$ and still come from site.js */

const DATA = {"people":{"product":{"label":"Product","who":"Aarav Mehta","job":"Product manager, 6 years","was":["Kite Lending","Paper Boat Books"],"lines":["Cut failed monthly payments from 18% to 12%","Ran weekly calls with 30 customers","Launched a new sign-up, used by 40,000 people"],"skills":"Discovery, SQL, pricing tests","cut":"I led a team of 40."},"tech":{"label":"Engineering","who":"Rohit Verma","job":"Backend engineer, 5 years","was":["Orbit Rides","Slate Apps"],"lines":["Cut the payment page from 4.1 to 1.3 seconds","Moved 2 crore records with no downtime","Wrote alerts that caught 9 of 11 failures first"],"skills":"Go, PostgreSQL, queues","cut":"I ran the whole platform team."},"sales":{"label":"Sales","who":"Nisha Iyer","job":"Business sales, 7 years","was":["Medley Supplies","Harbour Foods"],"lines":["Signed 62 clinics and shops in one year","Raised repeat orders from 31% to 44%","Wrote the call script a team of 9 uses"],"skills":"Field sales, renewals, Marathi","cut":"I doubled the revenue of the company."},"support":{"label":"Support","who":"Farah Khan","job":"Support lead, 5 years","was":["Homely Rentals","Trail Travel"],"lines":["Cut the first reply from 9 hours to 2","Wrote 45 saved answers in Hindi and English","Trained 12 new joiners"],"skills":"Chat, phone, writing help pages","cut":"I won the best manager award."}},"companies":{"pay":{"label":"Payments","name":"Lumen Pay","what":"Payments for small shops","to":"Priya Nair"},"care":{"label":"Clinics","name":"Northlight Clinics","what":"Family clinics in five cities","to":"Dev Rao"},"food":{"label":"Groceries","name":"Basket Lane","what":"Weekly groceries, delivered","to":"Leena George"}},"pitches":{"product.pay":{"role":"Senior product manager, Payments","post":"You will own how we retry failed monthly payments for small merchants.","title":"Retry a failed autopay on salary day, not the next morning","noticed":"This role owns how Lumen Pay retries failed monthly payments for small shops.","first":"When the account was short, wait for the payer’s usual salary day. Test it on one group of shops for two weeks.","line":0,"before":"At Kite Lending I cut failed monthly payments from 18% to 12%.","opts":[["Retry every day","More bank refusals, and annoyed payers"],["Ask the payer to pay by hand","Works, but needs a person each time"]],"pick":["Retry on salary day","The money is there, and nobody is asked twice"],"plan":["Sort last quarter’s failures by reason","Test with one group of shops","Roll out, or stop and say why"],"measure":"Share of failed payments that clear within ten days","guard":"Bank refusals must not rise","q":"You cut failures from 18% to 12%. Which change did most of it?"},"product.care":{"role":"Product manager, Bookings","post":"You will reduce the number of patients who book and do not come.","title":"Let a patient move the visit in one tap, instead of missing it","noticed":"This role is about patients who book and do not come.","first":"Send one message the evening before with two choices: I am coming, or move it. Try it in two clinics first.","line":1,"before":"I ran weekly calls with 30 customers, so I would start by calling people who missed a visit.","opts":[["Charge for missed visits","Punishes the people who are most unwell"],["Send three reminders","Easy to ignore, and nothing to press"]],"pick":["One message, two choices","A moved visit is a visit kept"],"plan":["Call 20 people who missed one","Run the message in two clinics","Bring it to the rest, city by city"],"measure":"Share of booked visits that happen, moved ones included","guard":"The front desk must not get more calls","q":"What would you ask a patient who did not come?"},"product.food":{"role":"Product manager, Subscriptions","post":"You will find out why families pause their weekly basket, and fix it.","title":"Offer a smaller basket before the pause button","noticed":"This role is about families who pause their weekly basket.","first":"When someone goes to pause, ask one question: too much food, or away? Offer half a basket for the first answer.","line":2,"before":"I launched a new sign-up that 40,000 people used, and measured each step of it.","opts":[["Discount the next basket","Pays people to keep food they waste"],["Hide the pause button","They leave for good, and tell others"]],"pick":["Offer half a basket","Solves the reason, not the button"],"plan":["Read the last 200 pauses","Show the question to one city","Keep it only if baskets last longer"],"measure":"Families still ordering eight weeks after they tried to pause","guard":"Food returned must not rise","q":"How did you decide what to leave out of that sign-up?"},"tech.pay":{"role":"Backend engineer, Payments","post":"You will make our payment callbacks reliable when a bank is slow.","title":"Give every bank its own queue, so one slow bank cannot hold up the rest","noticed":"This role is about payment callbacks when a bank is slow.","first":"Split the single queue by bank and put a time limit on each. Run it beside the old one before switching.","line":0,"before":"At Orbit Rides I cut the payment page from 4.1 to 1.3 seconds.","opts":[["Add more machines","They would all wait on the same slow bank"],["Retry faster","Makes a slow bank slower"]],"pick":["A queue for each bank","A problem stays where it started"],"plan":["Measure delay, bank by bank","Run both queues side by side","Move over, one bank at a time"],"measure":"Callbacks answered within five seconds, at the slowest hour","guard":"No payment is counted twice","q":"What broke first when you made that page faster?"},"tech.care":{"role":"Backend engineer, Records","post":"You will bring patient records from five cities into one system.","title":"Move one clinic at a time, with a way back","noticed":"This role brings patient records from five cities into one system.","first":"Copy one small clinic, run both systems for a week and compare every record. Only then move the next.","line":1,"before":"I moved 2 crore records with no downtime, by keeping both copies running.","opts":[["Move everything in one night","One mistake reaches every patient"],["Keep five systems and join them","Five places to fix, for ever"]],"pick":["Clinic by clinic, with a way back","A mistake touches one clinic for one day"],"plan":["List every field, and who reads it","One clinic on both systems","The rest, two clinics a week"],"measure":"Records that match exactly in both systems","guard":"No clinic waits at the desk","q":"How did you know the two copies were the same?"},"tech.food":{"role":"Backend engineer, Delivery","post":"You will warn customers early when a delivery will be late.","title":"Say “late” when the van leaves, not when it is late","noticed":"This role is about warning customers before a delivery is late.","first":"The hour of packing already says a lot. Use it to send an honest new time as the van leaves.","line":2,"before":"I wrote alerts that caught 9 of 11 failures before a customer did.","opts":[["Show the van on a map","Looks good, and tells people too late"],["Promise wider hours","True, but no help to anyone waiting"]],"pick":["A new time as the van leaves","Early enough to change a plan"],"plan":["Compare packing and arrival times","Send new times on ten routes","Add routes where they prove right"],"measure":"New times that turn out right within 20 minutes","guard":"Fewer “where is it” calls, not more","q":"Tell me about one of the two failures your alerts missed."},"sales.pay":{"role":"Sales manager, Small shops","post":"You will bring small shops in Pune on to Lumen Pay.","title":"Start with shops that already ask for UPI refunds","noticed":"This role brings small shops in Pune on to Lumen Pay.","first":"Visit one market street. Lead with refunds, the thing a shop does by hand today, and sign up on the spot.","line":0,"before":"I signed 62 clinics and shops in one year at Medley Supplies.","opts":[["Cut the fee for new shops","They leave when the offer ends"],["Phone a bought list","Nobody asked for the call"]],"pick":["One street, one real problem","Shops hear it from the shop next door"],"plan":["Two days listening on one street","Sign up 20 shops, by hand","Write down what worked, then repeat"],"measure":"Shops still using it 30 days after they joined","guard":"No shop signed that did not need it","q":"What did the clinics that said no have in common?"},"sales.care":{"role":"Partnerships, Clinics","post":"You will bring companies on to our yearly check-up plan.","title":"Sell the check-up to the person who plans the office day","noticed":"This role brings companies on to a yearly check-up plan.","first":"Offer one check-up day at the office, with results explained the same week. Ask for the year only after it.","line":1,"before":"I raised repeat orders from 31% to 44% by calling a week after each delivery.","opts":[["Send a brochure to every HR team","Nobody buys health from a PDF"],["Offer the lowest price","Then we are only a price"]],"pick":["One good day, then the year","People ask for it again by themselves"],"plan":["Meet ten office managers","Run three check-up days","Ask each one for the year"],"measure":"Companies that take the year after the first day","guard":"Results always sent within the week","q":"Walk me through the call you made a week later."},"sales.food":{"role":"City sales lead","post":"You will open housing societies in Bengaluru for weekly delivery.","title":"Win one tower before asking for the whole society","noticed":"This role opens housing societies for weekly delivery.","first":"Choose the tower with most families, deliver to ten of them for a month, and let them speak at the society meeting.","line":2,"before":"I wrote the call script a team of 9 uses, from what customers had said to us.","opts":[["Pay the society for a stall","Busy for one Sunday, then forgotten"],["Leaflets at each door","No name behind them"]],"pick":["Ten families in one tower","Neighbours believe neighbours"],"plan":["Pick three societies, one tower each","Ten families, four baskets each","Go to the meeting with them"],"measure":"Families who join without a visit from us","guard":"No free baskets after week four","q":"What is the first line of that script, and why?"},"support.pay":{"role":"Support lead, Merchants","post":"You will lead support for shops when a payment is stuck.","title":"Tell the shop where the money is, before it asks","noticed":"This role leads support for shops whose payment is stuck.","first":"Most stuck payments have one of a few reasons. Write each in plain Hindi and English, and send it when the payment stops.","line":1,"before":"I wrote 45 saved answers in Hindi and English that every shift still uses.","opts":[["Hire for the evening rush","Faster answers to the same question"],["A chat robot","A worried shop wants a fact, not a chat"]],"pick":["Say it first, in plain words","The best call is the one not needed"],"plan":["Sort 300 calls by reason","Write and send the top five","Add the rest, drop what is ignored"],"measure":"Calls for every 100 stuck payments","guard":"Shops must say the words are clear","q":"Read me one of those answers as you would write it for us."},"support.care":{"role":"Patient support lead","post":"You will make sure no patient waits a day for an answer.","title":"Answer the medicine questions first","noticed":"This role makes sure no patient waits a day for an answer.","first":"Sort messages by risk, not by time. A question about medicine goes to a nurse within the hour.","line":0,"before":"At Homely Rentals I cut the first reply from 9 hours to 2.","opts":[["Answer strictly in order","A form can wait. A dose cannot"],["One big team for everything","Nurses end up answering about parking"]],"pick":["Sort by risk","The urgent few are never at the back"],"plan":["Read a week of messages","Two lines in one city: urgent, and the rest","Train every desk, then widen"],"measure":"Medicine questions answered within an hour","guard":"No other message waits past the day","q":"Which hours did you win back first, and how?"},"support.food":{"role":"Customer support lead","post":"You will build the support team for our second city.","title":"Let the person who picks up also fix it","noticed":"This role builds the support team for a second city.","first":"Give each agent a small daily limit to refund or resend without asking. Read the week’s cases together on Friday.","line":2,"before":"I trained 12 new joiners, each by sitting beside them for the first week.","opts":[["Every refund goes to a manager","Slow, and it tells agents we do not trust them"],["Copy the first city as it is","Its rules were made for other problems"]],"pick":["A small limit, and trust","One call, one answer"],"plan":["Sit with the first city for a week","Hire four, train them on real cases","Friday reviews, then set the limit"],"measure":"Problems solved in the first call","guard":"Refunds stay inside the limit","q":"How would you tell that a new joiner was ready?"}}};
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/* ---- the desk: a page made from a resume and a job post, with a thread from each fact to its line */
const papers = $('#papers'), sheet = $('#sheet'), threads = $('#threads'), refs = $$('.ref', sheet), postLine = $('#postLine');
const lines = () => $$('#facts li, #facts2 li');
let now = factsOf(DATA, 'product', 'pay'), used = lines()[now.line], run = 0;
const cut = new Set();
let isPlaying = false;

function route(from, to, cls = '') {
  const box = papers.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const isLeft = b.left < a.left, isNarrow = box.width < 700;
  const x1 = (isNarrow ? a.left + a.width / 2 : isLeft ? a.left : a.right) - box.left, y1 = (isNarrow ? a.bottom : a.top + a.height / 2) - box.top;
  const x2 = isNarrow ? b.right - 8 - box.left : (isLeft ? b.right : b.left) - box.left, y2 = b.top + b.height / 2 - box.top;
  const pull = isNarrow ? 0 : Math.max(60, Math.abs(x2 - x1) * .5), side = isLeft ? -1 : 1, edge = box.width - 5;
  const d = isNarrow ? `M${x1} ${y1}C${x1} ${y1 + 30} ${edge} ${y1 + 30} ${edge} ${(y1 + y2) / 2}S${edge} ${y2} ${x2} ${y2}` : `M${x1} ${y1}C${x1 + side * pull} ${y1} ${x2 - side * pull} ${y2} ${x2} ${y2}`;
  return `<path class="${cls}" d="${d}"/><circle cx="${x2}" cy="${y2}" r="5.5"/>`;
}
function tie(isDrawn) {
  if (isPlaying) return;
  const ties = [[refs[0], postLine, 'ed1'], [refs[1], used, 'ed3']];
  threads.innerHTML = ties.map(([a, b, id]) => cut.has(id) ? '' : `<g>${route(a, b)}</g>`).join('');
  threads.classList.toggle('draw', Boolean(isDrawn) && !still);
  if (isDrawn && !still) $$('path', threads).forEach((p) => { const n = p.getTotalLength(); p.style.setProperty('--len', n); p.style.strokeDasharray = n; });
}
function mark() { lines().forEach((l) => l.classList.toggle('used', l === used)); }

function put(work, company, isPlayed) {
  now = factsOf(DATA, work, company);
  $$('[data-f]').forEach((s) => { s.textContent = now[s.dataset.f]; });
  used = lines()[now.line]; cut.clear(); mark(); if (wide.matches) underline();
  refs.forEach((r) => r.classList.remove('off')); $('#unsure').hidden = true;
  if (isPlayed) play(work, company); else tie();
}
async function play() {
  const mine = ++run;
  $('#deskSaid').textContent = `A new page: ${now.title}. One fact comes from the job post, and one from the resume. The line ${now.cut} was taken out.`;
  if (still) return tie();
  threads.innerHTML = ''; isPlaying = true;
  $$('.slip', papers).forEach((s) => { s.classList.remove('swap'); void s.offsetWidth; s.classList.add('swap'); });
  sheet.classList.remove('fresh'); void sheet.offsetWidth;
  $$('h3, h4, p:not(.unsure)', sheet).forEach((e, i) => { e.classList.add('wr'); e.style.setProperty('--d', `${120 + i * 90}ms`); });
  sheet.classList.add('fresh');
  await wait(950); if (mine === run) { isPlaying = false; tie(true); }
}
$$('#choose input').forEach((i) => i.addEventListener('change', () => { const f = $('#choose'); put(f.elements.work.value, f.elements.company.value, true); }));
$('#choose').addEventListener('submit', (e) => e.preventDefault());
$('#choose').reset();
mark(); tie();
document.fonts?.ready.then(() => tie(true));

/* a line that was changed is no longer backed by its source, and says so */
$$('.ed', sheet).forEach((e) => {
  e.contentEditable = 'plaintext-only'; if (e.contentEditable !== 'plaintext-only') e.contentEditable = 'true';
  e.setAttribute('role', 'textbox'); e.setAttribute('aria-label', e.closest('p').previousElementSibling.textContent); e.spellcheck = false;
  e.addEventListener('input', () => { cut.add(e.id); $('#unsure').hidden = false; ({ ed1: refs[0], ed3: refs[1] })[e.id]?.classList.add('off'); if (e.id === 'ed3') used.classList.remove('used'); tie(); });
  e.addEventListener('keydown', (k) => { if (k.key === 'Enter') { k.preventDefault(); e.blur(); } });
});
refs.forEach((r, i) => {
  const line = () => (i ? used : postLine), hot = (on) => line().classList.toggle('hot', on);
  r.addEventListener('mouseenter', () => hot(true)); r.addEventListener('mouseleave', () => hot(false)); r.addEventListener('focus', () => hot(true)); r.addEventListener('blur', () => hot(false));
  r.addEventListener('click', (e) => { e.preventDefault(); const b = line().getBoundingClientRect(); if (b.bottom > innerHeight || b.top < 80) line().scrollIntoView({ block: 'center', behavior: still ? 'instant' : 'smooth' }); });
});

/* ---- the case study opens like a leaflet, once, when it comes into view */
const fold = $('#fold');
if (!still && innerWidth > 1000 && fold.getBoundingClientRect().top > innerHeight) {
  fold.classList.add('shut');
  const open = new IntersectionObserver(([e]) => { if (e.isIntersecting) { fold.classList.remove('shut'); open.disconnect(); } }, { rootMargin: '0px 0px -38% 0px' });
  open.observe(fold);
}

/* ---- one sheet of paper, followed to the offer. On a phone each step keeps its own picture */
const story = $('#story'), stage = $('#stage'), beats = $$('.beats > li', story), scenes = beats.map((b) => $('.scene', b)), wide = matchMedia('(min-width: 1001px) and (min-height: 600px)'), pin = $('.pin', story);
let at = 0;
const mover = $('#mover'), underline = () => {
  // The line in the job post is the first shape of the sheet: it lies exactly under those words.
  const p = $('.s-why p', scenes[0]); let x = 0, y = 0;
  for (let e = p; e && e !== stage; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
  const set = (name, v) => mover.style.setProperty(name, `${v}px`);
  set('--ux', x - scenes[0].offsetWidth / 2); set('--uy', y - scenes[0].offsetHeight / 2); set('--uw', p.offsetWidth); set('--uh', p.offsetHeight);
};
// While it is held, each heading is a button: scroll to the step, or press it.
const steps = beats.map((b, i) => {
  const h = $('h3', b), p = $('p', b), words = h.textContent, step = document.createElement('button'), more = document.createElement('div');
  step.type = 'button'; step.className = 'step'; step.textContent = words; more.className = 'more'; p.before(more); more.append(p); step.addEventListener('click', () => jump(i));
  return { h, step, words };
});
const span = () => story.offsetHeight - pin.offsetHeight, topOf = () => pin.parentElement.getBoundingClientRect().top - parseFloat(getComputedStyle(pin).top);
const jump = (i) => (wide.matches ? scrollTo({ top: scrollY + topOf() + span() * (i + .5) / 6, behavior: still ? 'instant' : 'smooth' }) : beats[i].scrollIntoView({ block: 'center', behavior: still ? 'instant' : 'smooth' }));
const go = (n) => { at = n; story.dataset.at = n + 1; beats.forEach((b, i) => { b.classList.toggle('now', i === n); steps[i].step.setAttribute('aria-expanded', i === n); }); scenes.forEach((s, i) => { s.classList.toggle('now', i === n); }); };
const place = () => {
  story.classList.toggle('live', wide.matches); story.closest('section').classList.toggle('pinned', wide.matches);
  steps.forEach(({ h, step, words }) => h.replaceChildren(wide.matches ? step : words)); scenes.forEach((s, i) => (wide.matches ? stage : beats[i]).append(s));
  if (wide.matches) { underline(); follow(); }
};
const follow = () => { if (!wide.matches) return; const n = Math.max(0, Math.min(5, Math.floor(-topOf() / span() * 6))); if (n !== at || !story.dataset.at) go(n); };
addEventListener('scroll', follow, { passive: true }); wide.addEventListener('change', place); place(); document.fonts?.ready.then(() => wide.matches && underline());

const tabs = $$('.tabs button'), ways = tabs.map((t) => $(`#${t.getAttribute('aria-controls')}`)), send = $('#go');
const show = (n, isFocused) => { tabs.forEach((t, i) => { t.setAttribute('aria-selected', i === n); t.tabIndex = i === n ? 0 : -1; ways[i].hidden = i !== n; }); if (isFocused) tabs[n].focus(); send.textContent = n === 0 ? 'Send' : 'Copy'; send.previousElementSibling.textContent = n === 0 ? 'A sample. Nothing is sent.' : 'You send this one yourself.'; };
tabs.forEach((t, i) => { t.addEventListener('click', () => show(i)); t.addEventListener('keydown', (e) => { const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (step) { e.preventDefault(); show((i + step + tabs.length) % tabs.length, true); } }); });
show(0);
send.addEventListener('click', async () => {
  if (send.textContent === 'Copy') { try { await navigator.clipboard.writeText($$('p:not(.w-n)', ways.find((w) => !w.hidden)).map((p) => p.innerText).join('\n\n')); send.textContent = 'Copied'; } catch { send.textContent = 'Could not copy'; } setTimeout(() => { send.textContent = 'Copy'; }, 2000); return; }
  if (send.textContent !== 'Send') return;
  send.textContent = 'Sent';
  await wait(still ? 0 : 450);
  jump(3);
  setTimeout(() => { send.textContent = 'Send'; }, 2500);
});

/* ---- the check: the tool itself, fetched as it comes near, and two lanes that show what leaves the page */
const check = $('#check'), box = $('#resume'), lanes = $('#lanes'), canvas = $('#lanesC');
let near = false;
new IntersectionObserver(([e], self) => { if (e.isIntersecting) { self.disconnect(); near = true; const s = document.createElement('script'); s.src = check.dataset.tool; document.head.append(s); } }, { rootMargin: '900px' }).observe(check);
if (window.PerformanceObserver) {
  const keys = [], asks = []; let began = 0, frame = 0, seen = false;
  lanes.hidden = false;
  const draw = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight, r = devicePixelRatio || 1, t = performance.now(), c = canvas.getContext('2d'), narrow = w < 700;
    if (canvas.width !== Math.round(w * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
    c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h); c.lineWidth = 2; c.lineJoin = 'round';
    const span = 9000, lane = (y, times, colour) => {
      c.beginPath(); c.strokeStyle = colour; c.moveTo(0, y);
      times.filter((k) => t - k < span).forEach((k, i) => { const x = w - (t - k) / span * w, up = 12 + (k * 7.3 % 13); c.lineTo(x - 5, y); c.lineTo(x - 1.5, y - up); c.lineTo(x + 2, y + up * .45); c.lineTo(x + 5, y); });
      c.lineTo(w, y); c.stroke();
    };
    lane(narrow ? 54 : 58, keys, '#FFB020'); lane(narrow ? 134 : 128, asks, '#9EA2FF');
    frame = seen && !still && keys.length && t - keys.at(-1) < span ? requestAnimationFrame(draw) : 0;
  };
  const start = () => { if (!frame) frame = requestAnimationFrame(draw); };
  const say = () => { $('#asked').textContent = asks.length; };
  const typed = () => { const t = performance.now(); if (!began) began = t; keys.push(t); if (keys.length > 200) keys.shift(); start(); };
  box.addEventListener('input', typed); check.addEventListener('click', (e) => { if (e.target.closest('button')) typed(); }); check.addEventListener('input', (e) => { if (e.target !== box) typed(); });
  new PerformanceObserver((all) => { all.getEntries().forEach((e) => { if (began && e.startTime > began) asks.push(e.startTime); }); say(); start(); }).observe({ type: 'resource' });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) start(); }).observe(canvas); new ResizeObserver(start).observe(canvas); say();
}

/* ---- switches: some are yours, some are built not to move */
$$('.swt').forEach((s) => {
  const words = s.closest('li').querySelector('p'); s.disabled = false;
  s.addEventListener('click', () => {
    if (s.classList.contains('never')) { s.classList.remove('no'); void s.offsetWidth; s.classList.add('no'); words.classList.add('said-no'); words.textContent = s.dataset.no; return; }
    const on = s.getAttribute('aria-checked') !== 'true'; s.setAttribute('aria-checked', on); words.textContent = on ? s.dataset.on : s.dataset.off;
  });
});

/* ---- resumes: the chosen one comes to the front, the rest wait behind it */
const looks = $$('#wear input'), sheets = $$('#rack figure');
const wear = () => { const n = looks.findIndex((i) => i.checked); sheets.forEach((f, i) => { const k = i - n, far = Math.min(3, Math.abs(k)), side = Math.sign(k), set = (a, v) => f.style.setProperty(a, v); set('--dx', side * far * (innerWidth < 700 ? 9 : side < 0 ? 11 : 27)); set('--dy', far * 1.5); set('--dr', side * far * 2.4); set('--ds', 1 - far * .07); set('--dz', 20 - Math.abs(k)); set('--db', 1 - far * .05); f.setAttribute('aria-hidden', k !== 0); }); };
looks.forEach((i) => i.addEventListener('change', wear)); sheets.forEach((f, i) => f.addEventListener('click', () => { looks[i].checked = true; wear(); })); wear();

/* ---- pay */
const pay = $('#ctc'), bar = $('#bar');
const count = () => {
  const lakhs = +pay.value, p = inHand({ ctc: lakhs * 100000, professionalTax: 2500 }), parts = [p.month, (p.employerPf + p.employeePf + p.gratuity) / 12, (p.tax.total + p.professionalTax) / 12];
  $('#ctcSay').textContent = `₹${lakhs} lakh`; pay.setAttribute('aria-valuetext', `₹${lakhs} lakh a year, ${rupees(p.month)} in hand a month`);
  $('#hand').textContent = rupees(p.month); parts.forEach((v, i) => { $(`#k${i + 1}`).textContent = rupees(v); bar.children[i].style.setProperty('--f', Math.max(.2, v / parts[0] * 100)); });
};
pay.addEventListener('input', count); $('#payF').addEventListener('submit', (e) => e.preventDefault()); count();
new ResizeObserver(() => { tie(); if (wide.matches) underline(); }).observe(papers);

/* ---- the companies whose jobs are read: a count for each name, or no figures at all when the count is old */
(() => {
  const board = $('#jobs'), day = board.dataset.counted, names = $$('#names li'), say = $('#boardSay');
  if (!day) return;
  if (isOld(day)) { $('h2', board).textContent = board.dataset.plain; $$('.ct', board).forEach((e) => e.remove()); say.remove(); return; }
  // One stop for the keyboard, then the arrow keys.
  const buttons = names.map((li, i) => { const b = Object.assign(document.createElement('button'), { type: 'button', className: 'co', tabIndex: i ? -1 : 0 }); b.append(...li.firstChild.childNodes); li.replaceChildren(b); return b; });
  let isTouched = false;
  const show = (i) => { names.forEach((li, n) => li.classList.toggle('on', n === i)); board.classList.toggle('one', i >= 0);
    // Near the right edge the count sits inside the name's end, so it is never cut.
    if (i >= 0) { const li = names[i]; li.classList.remove('flip'); li.classList.toggle('flip', $('.ct', li).getBoundingClientRect().right > innerWidth - 8); } };
  const mine = (i) => { isTouched = true; show(i); };
  board.classList.add('live-b');
  buttons.forEach((b, i) => {
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') mine(i); });
    b.addEventListener('focus', () => mine(i)); b.addEventListener('click', () => mine(i));
    b.addEventListener('keydown', (e) => {
      const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: buttons.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault(); const next = buttons[(to + buttons.length) % buttons.length]; b.tabIndex = -1; next.tabIndex = 0; next.focus();
    });
  });
  $('#names').addEventListener('pointerleave', () => { if (!$('#names').contains(document.activeElement)) show(-1); });
  $('#names').addEventListener('focusout', (e) => { if (!$('#names').contains(e.relatedTarget)) show(-1); });
  if (still) return;
  // Once, when it comes into view, a marker passes over the first few names. Under five seconds, and it stops when touched.
  new IntersectionObserver(async ([seen], watch) => {
    if (!seen.isIntersecting) return;
    watch.disconnect();
    for (const i of [0, 1, 4, 7, 8, -1]) { if (isTouched) return; show(i); await wait(800); }
  }, { threshold: .6 }).observe($('#names'));
})();

/* ---- a practice question on a clock. Nothing listens: it counts seconds, and the good lengths are the app's own */
(() => {
  const ALL = [
 {"q": "Why should we take you and not someone with more years?", "from": 30, "to": 90, "say": "30 to 90 seconds", "kind": "tough",
  "needs": ["What this job needs most", "Where you did exactly that", "What you would do in the first month"]},
 {"q": "Tell me about yourself.", "from": 60, "to": 120, "say": "1 to 2 minutes", "kind": "intro",
  "needs": ["What you do now, in one sentence", "Two things you did that matter for this job", "Why you are looking, and why here"]},
 {"q": "Tell me about something that went wrong and was your fault.", "from": 60, "to": 150, "say": "1 to 2½ minutes", "kind": "behaviour",
  "needs": ["What happened, without excuses", "What you did in the first hours", "What you do differently since"]}
], MOST = 180, clock = $('#prT'), band = $('#prB'), say = $('#prS'), go = $('#prGo'), list = $('#prN');
  let n = 0, began = 0, timer = 0, spent = 0;
  const face = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const draw = (s) => { clock.textContent = face(s); band.style.setProperty('--at', Math.min(1, s / MOST)); };
  const left = () => $$('input', list).filter((i) => !i.checked).map((i) => i.nextElementSibling.textContent);
  const verdict = () => {
    const { from, to } = ALL[n], long = spent < from ? 'Short.' : spent > to ? 'Long.' : 'A good length.', miss = left();
    say.innerHTML = `<span class="sr">${face(spent)}. </span>${long} This one takes ${ALL[n].say}. ${miss.length === 3 ? 'Tick what you got in.' : miss.length ? `Next time, add: ${miss[0]}.` : 'And you got all three in.'}`;
  };
  const stop = (isSaid = true) => { clearInterval(timer); timer = 0; go.textContent = 'Start again'; if (isSaid) verdict(); };
  const start = () => {
    $$('input', list).forEach((i) => { i.checked = false; }); began = Date.now(); spent = 0; draw(0); go.textContent = 'Stop'; say.textContent = 'Go. Say it aloud, to the end.';
    timer = setInterval(() => { spent = Math.min(MOST, (Date.now() - began) / 1000); draw(spent); if (spent >= MOST) stop(); }, still ? 1000 : 100);
  };
  go.addEventListener('click', () => { if (timer) { spent = Math.min(MOST, (Date.now() - began) / 1000); draw(spent); stop(); } else start(); });
  list.addEventListener('change', () => { if (!timer && spent) verdict(); });
  const put = () => {
    const { q, from, to, needs } = ALL[n]; clearInterval(timer); timer = 0; spent = 0; draw(0); go.textContent = 'Start the clock'; $('#prQ').textContent = q;
    band.style.setProperty('--a', `${from / MOST * 100}%`); band.style.setProperty('--w', `${(to - from) / MOST * 100}%`);
    $$('li', list).forEach((li, i) => { $('span', li).textContent = needs[i]; $('input', li).checked = false; });
    say.textContent = `A good answer to this one takes ${ALL[n].say}.`;
  };
  $('#prNext').addEventListener('click', () => { n = (n + 1) % ALL.length; put(); }); put();
})();
})();
