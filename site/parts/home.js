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
    company: c.name, letter: c.name[0], city: x.city,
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

const DATA = {"about":"The people are examples. Every job is real: company, title and city are as in the company’s own post, open on the day in \"seen\". \"post\" and \"noticed\" say in our words what that post asks for. Never put a reply, a person, a result, an inside figure, a problem or an opinion beside a real company. Before a release, look the twelve up again and change \"seen\".","seen":"2026-12-30","people":{"product":{"label":"Product","who":"Aarav Mehta","job":"Product manager, 6 years","was":["Lending start-up","Online bookshop"],"lines":["Cut failed monthly payments from 18% to 12%","Ran weekly calls with 30 customers","Launched a new way to join, used by 40,000 people"],"skills":"Discovery, SQL, pricing tests","cut":"I led a team of 40."},"growth":{"label":"Growth","who":"Nisha Iyer","job":"Growth marketing, 7 years","was":["Learning app","Food delivery start-up"],"lines":["Raised first-week use from 31% to 44%","Ran 60 tests in a year, and kept 14","Wrote the launch pages for three products"],"skills":"Funnels, SQL, writing","cut":"I doubled the revenue of the company."},"design":{"label":"Design","who":"Farah Khan","job":"Designer, 6 years","was":["Travel site","Design studio"],"lines":["Cut a booking form from 14 fields to 6","Built a type and colour system for 5 brands","Tested every flow with 8 people before launch"],"skills":"Figma, type, prototyping","cut":"I won the best designer award."},"tech":{"label":"Engineering","who":"Rohit Verma","job":"Backend and data engineer, 7 years","was":["Cab booking app","Billing software company"],"lines":["Cut the slowest page from 4.1 to 1.3 seconds","Moved 2 crore records with no downtime","Wrote alerts that caught 9 of 11 failures first"],"skills":"Go, PostgreSQL, Spark","cut":"I ran the whole platform team."}},"companies":{"razorpay":{"label":"Razorpay","name":"Razorpay"},"paytm":{"label":"Paytm","name":"Paytm"},"sarvam":{"label":"Sarvam AI","name":"Sarvam AI"}},"pitches":{"product.razorpay":{"role":"Product Manager II - Payment Methods","city":"Bengaluru","post":"Meeting customers first-hand, before deciding what to build","title":"Spend the first two weeks with ten businesses, before writing a roadmap","noticed":"This role starts with meeting customers first-hand.","first":"Sit with ten businesses while they set up a payment method. Write down each place they stop, and rank those by how often they come up.","line":1,"before":"I ran weekly calls with 30 customers, and chose what to build from them.","opts":[["Send a survey to everyone","Many answers, and no sight of the problem"],["Start from the feature requests","Tells you the answer they thought of, not the need"]],"pick":["Watch ten businesses at work","You see the step they would not think to mention"],"plan":["Meet ten businesses, and write it up","Test the top finding with a small group","Build it, or drop it and say why"],"measure":"Businesses that finish setting up without asking for help","guard":"Payments must not fail more often","q":"How did you choose which 30 customers to call?"},"product.paytm":{"role":"Product Management - UPI Growth","city":"Noida","post":"A plan for when a payment fails","title":"Give each kind of failed payment its own plan, and its own words","noticed":"This role writes the playbooks for payment failures.","first":"Sort failures by reason first. For the most common ones, agree who acts, by when, and what the person paying is told.","line":0,"before":"At a lending start-up I cut failed monthly payments from 18% to 12%.","opts":[["One plan for every failure","Too general to help at two in the morning"],["Retry everything by itself","Helps some failures, and hides the rest"]],"pick":["A short plan for each reason","People know what to do without a meeting"],"plan":["Sort one month of failures by reason","Write and rehearse the top three plans","Add the rest, and review each real use"],"measure":"Time from the first alert to a clear message for the payer","guard":"No payment is taken twice","q":"You cut failures from 18% to 12%. Which change did most of it?"},"product.sarvam":{"role":"Product Manager","city":"Bengaluru","post":"Shipping something small every week","title":"One small release each Friday, chosen from that week’s user calls","noticed":"This role ships product every week.","first":"Talk to five users by Tuesday, pick one thing they could not do, and release a small version of it on Friday.","line":2,"before":"I launched a new way to join that 40,000 people used, and measured each step of it.","opts":[["A large release each quarter","You learn once in three months"],["Ship whatever is ready","Fast, but nobody knows what it was for"]],"pick":["One question, one release","Each week ends with something learned"],"plan":["Set up the calls and the measures","Four small releases, one a week","Keep what people use, and remove the rest"],"measure":"Releases that people use again the week after","guard":"Quality checks pass before every release","q":"How did you decide what to leave out of that launch?"},"growth.razorpay":{"role":"Senior Product Marketing Manager","city":"Bengaluru","post":"How the AI products are explained and sold","title":"Explain each AI product by the hour of work it takes away","noticed":"This role owns how the AI products are explained and sold.","first":"Ask fifteen customers what they did by hand last week. Write one page for each product that starts with that task, and test it.","line":2,"before":"I wrote the launch pages for three products, each from customers’ own words.","opts":[["Lead with the technology","Impresses engineers, and loses the buyer"],["One story for the whole range","Easy to remember, hard to act on"]],"pick":["Start with the task","A buyer knows at once if it is for them"],"plan":["Interview fifteen customers","Test new pages for two products","Take the winning shape to the rest"],"measure":"Visitors who ask for a trial after reading","guard":"Sales calls must not start with confusion","q":"Which of your three launch pages worked least well, and why?"},"growth.paytm":{"role":"Growth Management - UPI","city":"Noida or Bengaluru","post":"Clear messages, and who can use what","title":"Make “can I use this?” the first question each journey answers","noticed":"This role works on message clarity and eligibility.","first":"Take one journey. Try the answer on the first screen, in plain words, and compare it with the order it has now.","line":0,"before":"I raised first-week use from 31% to 44% at a learning app, by changing what people saw first.","opts":[["Send more reminders","Brings people back to the same doubt"],["Offer cashback","Pays for a click, not for a habit"]],"pick":["Say it first, in plain words","Fewer people start, and more of them finish"],"plan":["Map one journey, step by step","Try the new first screen with a small share","Bring it to the next two journeys"],"measure":"People who finish, out of those who start","guard":"Complaints must not rise","q":"Which single change did most for first-week use?"},"growth.sarvam":{"role":"Senior Manager, Growth Marketing","city":"Bengaluru","post":"A shorter wait between signing in and a first result","title":"Get a developer to a first working answer in five minutes","noticed":"This role shortens the time to a first result.","first":"Time ten developers from a new account to a first result. Shorten the slowest step, then time ten more.","line":1,"before":"I ran 60 tests in a year and kept 14, each with a measure set before it began.","opts":[["Bring in more people","Fills the top, and leaves the first hour as it is"],["A longer welcome email","Asks for reading before anything works"]],"pick":["Shorten the slowest step","Everybody who joins later gains"],"plan":["Watch ten developers, with a clock","Shorten the slowest step, and time it again","Repeat, one step every two weeks"],"measure":"Minutes from a new account to a first working result","guard":"New accounts must still be real people","q":"Tell me about a test you were sure of, and lost."},"design.razorpay":{"role":"Lead Communication Designer","city":"Bengaluru","post":"Campaign ideas nobody has asked for yet","title":"Three campaign ideas on the wall every month, before a brief exists","noticed":"This role pitches campaigns before anyone asks.","first":"Hold one hour each month where the team shows three rough ideas. Pick one, and make it real in two weeks.","line":1,"before":"I built a type and colour system for five brands, so each campaign started from something solid.","opts":[["Wait for the brief","Good answers to the wrong question"],["A large campaign each year","One chance to be right"]],"pick":["Three rough ideas a month","Cheap to drop, and quick to grow"],"plan":["Learn the brand, and who decides","Run the first two idea hours","Take one idea to a full campaign"],"measure":"Ideas that began in the team and went live","guard":"The work already promised must stay on time","q":"Which of your five brands was hardest to give a voice?"},"design.paytm":{"role":"Web Graphic Designer","city":"Noida","post":"Design explained by reasons, not by taste","title":"Show each design with the one reason it exists","noticed":"This role explains design by reasons, not taste.","first":"Put one line under every design: what it should make a reader do. Judge the layout against that line, together.","line":2,"before":"I tested every flow with eight people before launch, and brought what they said to the review.","opts":[["Show three options each time","Turns a review into a vote"],["Send the file and wait","The reasons never reach the room"]],"pick":["One design, one reason","The talk is about the reader"],"plan":["Agree the line for current work","Use it in every review for a month","Write a short guide from what helped"],"measure":"Designs approved in the first or second review","guard":"Reviews must not take longer","q":"Tell me about a design you liked and dropped."},"design.sarvam":{"role":"Product Designer","city":"Bengaluru","post":"Abstract ideas turned into simple flows","title":"Let people hear the result before they fill in a single setting","noticed":"This role turns abstract ideas into flows people understand.","first":"Open on a working example that anyone can play. Show the settings only when somebody wants to change it.","line":0,"before":"At a travel site I cut a booking form from 14 fields to 6.","opts":[["A guided tour","People skip it, then get lost"],["Every setting on one screen","Complete, and hard to begin"]],"pick":["Begin with a working example","You understand it by using it"],"plan":["Watch eight people try a first task","Draw and test two openings","Ship the better one, then the next flow"],"measure":"People who finish a first task with no help","guard":"Experts must reach the settings as fast as before","q":"Which of the 14 fields was hardest to remove?"},"tech.razorpay":{"role":"Lead Database Administrator","city":"Bengaluru","post":"Backup and recovery of the databases","title":"Bring one database back from its backup every month, with a clock","noticed":"This role owns backup and recovery.","first":"Restore one database from its backup into a safe copy, and time it. Do it again each month, with a different one.","line":1,"before":"I moved 2 crore records with no downtime, by keeping both copies running.","opts":[["Check that backups finished","A finished backup may still not open"],["Practise once a year","People and systems change in between"]],"pick":["A real restore each month","You know the time it takes, and that it works"],"plan":["Restore one database, with a clock","Write the steps so that anyone can follow","Make the monthly test run by itself"],"measure":"Time to bring back a database, measured each month","guard":"Live systems must not slow down","q":"How did you know the two copies were the same?"},"tech.paytm":{"role":"Senior Data Engineer","city":"Noida","post":"Data jobs that stay correct and are easy to run","title":"Give every data job a one-page note and a check that can fail it","noticed":"This role keeps data jobs correct and easy to run.","first":"Start with the five jobs that others depend on most. Add a check on the result, and a note on what to do when it fails.","line":2,"before":"I wrote alerts that caught 9 of 11 failures before a customer did.","opts":[["Alert on everything","People learn to ignore it"],["Rewrite the old jobs first","Months of work before anything is safer"]],"pick":["Checks on the jobs that matter most","Wrong data stops before anyone reads it"],"plan":["List the jobs, and who relies on them","Add checks and notes to the first five","Make both part of every new job"],"measure":"Wrong results found by a check, not by a reader","guard":"Jobs must still finish on time","q":"Tell me about one of the two failures your alerts missed."},"tech.sarvam":{"role":"Software Development Engineer 2, API Platform","city":"Bengaluru","post":"Tests that let the team ship fast and break nothing","title":"Replay a day of real request shapes before each release","noticed":"This role builds the tests that protect the APIs customers use.","first":"Record the shape of requests, never their content. Replay them against the new version and compare the answers and the time taken.","line":0,"before":"At a cab booking app I cut the slowest page from 4.1 to 1.3 seconds.","opts":[["Write more unit tests","Useful, but they miss real traffic"],["Release slowly and watch","A customer finds the fault first"]],"pick":["Replay before release","Faults show on our side, not theirs"],"plan":["Record shapes for one API","Replay them on every change","Add the rest, one API at a time"],"measure":"Faults found before release, out of all found","guard":"No customer content is ever stored","q":"What broke first when you made that page faster?"}}};
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/* ---- the desk: a page made from a resume and a job post, with a thread from each fact to its line */
const papers = $('#papers'), sheet = $('#sheet'), threads = $('#threads'), refs = $$('.ref', sheet), postLine = $('#postLine');
const lines = () => $$('#facts li, #facts2 li');
let now = factsOf(DATA, 'product', 'razorpay'), used = lines()[now.line], run = 0;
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
const show = (n, isFocused) => { tabs.forEach((t, i) => { t.setAttribute('aria-selected', i === n); t.tabIndex = i === n ? 0 : -1; ways[i].hidden = i !== n; }); if (isFocused) tabs[n].focus(); send.textContent = n === 0 ? 'Send' : 'Copy'; send.previousElementSibling.textContent = n === 0 ? 'Nothing is sent from this page.' : 'You send this one yourself.'; };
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
