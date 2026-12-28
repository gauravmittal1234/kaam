import { inShort, inWordsOf, layOut, PICTURE, readCounts, STEPS, weakStep } from '../../logic/search.mjs';
import { el } from '../../logic/dom.mjs';
import { announcer, byId, complain } from '../../logic/form.mjs';

const tell = announcer(byId('said')), canvas = byId('picture'), pen = canvas.getContext('2d');
const INK = '#12142B', MUTE = '#5B5F74';
const BAR = { kept: '#3B3FD8', lost: '#8A8EA3', offer: '#FFB020' };
const FLOW = { kept: '#C9CBF5', lost: '#E3E5ED', offer: '#FFE3AE' };
const font = (size, weight = 400) => `${weight} ${size}px Inter, system-ui, sans-serif`;
let counts = null, isTouched = false;

function words(text, x, y, size, { weight = 400, colour = INK, most = 940, align = 'left' } = {}) {
  pen.textAlign = align; pen.fillStyle = colour; pen.font = font(size, weight);
  // Long words are set smaller, never cut.
  while (pen.measureText(text).width > most && size > 20) { size -= 2; pen.font = font(size, weight); }
  pen.fillText(text, x, y);
}
function draw() {
  const { size, bar } = PICTURE, { bars, flows } = layOut(counts);
  pen.fillStyle = '#FFFFFF'; pen.fillRect(0, 0, size, size);
  pen.letterSpacing = '-1.4px';
  words('My job search', 64, 132, 68, { weight: 600 });
  pen.letterSpacing = '0px';
  words(inShort(counts, byId('time').value.trim()), 64, 192, 40, { colour: MUTE });
  for (const f of flows) {
    const mid = (f.x1 + f.x2) / 2;
    pen.fillStyle = FLOW[f.kind];
    pen.beginPath(); pen.moveTo(f.x1, f.y1);
    pen.bezierCurveTo(mid, f.y1, mid, f.y2, f.x2, f.y2); pen.lineTo(f.x2, f.y2 + f.h2);
    pen.bezierCurveTo(mid, f.y2 + f.h2, mid, f.y1 + f.h1, f.x1, f.y1 + f.h1);
    pen.closePath(); pen.fill();
  }
  for (const b of bars) {
    pen.fillStyle = BAR[b.kind];
    pen.fillRect(b.x, b.y, bar, b.h || 3);
    const n = b.n.toLocaleString('en-IN');
    if (b.kind === 'lost') { words(n, b.x + bar + 14, b.y + 36, 46, { weight: 600, colour: MUTE, most: 190 }); words(b.name, b.x + bar + 14, b.y + 80, 36, { colour: MUTE, most: 210 }); }
    else { words(n, b.x, PICTURE.top - 74, 64, { weight: 600, most: 170 }); words(b.name, b.x, PICTURE.top - 24, 38, { most: 210 }); }
  }
  pen.fillStyle = '#E3E5ED'; pen.fillRect(64, 990, size - 128, 2);
  words('rolish.in/tools', size - 64, 1042, 32, { colour: MUTE, align: 'right' });
  words('Count of companies', 64, 1042, 32, { colour: MUTE });
}

const NEXT = { reply: ['/guides/email-hiring-manager/', 'How to email a hiring manager'], interview: ['/guides/current-and-expected-ctc/', 'What to say about pay and notice'], offer: ['/tools/interview-questions/', 'Practise one likely question'] };
function work() {
  const { counts: read, faults } = readCounts(Object.fromEntries(STEPS.map((s) => [s, byId(s).value])));
  for (const step of STEPS) {
    const fault = faults[step], input = byId(step);
    complain(input, fault?.say ?? '');
    if (fault?.fix) byId(`${step}E`).append(' ', el('button', { type: 'button', class: 'fix', onclick: () => { input.value = fault.fix; work(); input.focus(); } }, `Make it ${fault.fix.toLocaleString('en-IN')}`));
  }
  const ok = Boolean(read);
  for (const id of ['save', 'copy', 'share']) byId(id).disabled = !ok;
  canvas.classList.toggle('waits', !ok);
  byId('weakTo').hidden = !ok;
  if (!ok) { byId('weak').textContent = 'Check the marked box first.'; byId('pictureN').textContent = 'The picture waits until the numbers fit together.'; byId('pictureN').hidden = false; tell('Check the marked box.'); return; }
  counts = read; draw();
  const { step, say } = weakStep(counts);
  byId('weak').textContent = say;
  byId('weakTo').hidden = !step;
  if (step) byId('weakTo').replaceChildren(el('a', { href: NEXT[step][0] }, NEXT[step][1]));
  canvas.setAttribute('aria-label', inWordsOf(counts));
  byId('pictureN').textContent = isTouched ? '' : 'These are sample numbers. Type your own.'; byId('pictureN').hidden = isTouched;
  if (isTouched) tell(`Picture updated. ${say}`);
}

const picture = () => new Promise((give, fail) => { canvas.toBlob((blob) => (blob ? give(blob) : fail(new Error('no picture'))), 'image/png'); });
const flash = (button, text) => { const label = button.dataset.label ??= button.textContent; button.textContent = text; setTimeout(() => { button.textContent = label; }, 2500); };
byId('save').addEventListener('click', async (e) => {
  const button = e.currentTarget;
  try {
    const a = el('a', { href: URL.createObjectURL(await picture()), download: 'my-job-search.png' });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); flash(button, 'Downloaded');
  } catch { flash(button, 'Could not save it'); }
});
byId('copy').addEventListener('click', async (e) => {
  const button = e.currentTarget;
  // The picture is handed over as a promise: Safari allows a copy only inside the press itself.
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture() })]); flash(button, 'Copied'); } catch { flash(button, 'Use Download instead'); }
});
const file = async () => new File([await picture()], 'my-job-search.png', { type: 'image/png' });
if (navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] })) {
  byId('share').hidden = false;
  byId('share').addEventListener('click', async () => { try { await navigator.share({ files: [await file()] }); } catch { /* the person closed it */ } });
}

const form = document.querySelector('#search form');
form.addEventListener('input', () => { isTouched = true; work(); });
form.addEventListener('submit', (e) => { e.preventDefault(); work(); });
// The sample goes when a box is chosen, so nobody mixes it with their own numbers by mistake.
form.addEventListener('focusin', (e) => { if (e.target.matches('.big-in')) e.target.select(); });
addEventListener('pageshow', (e) => { if (e.persisted) work(); });
work();
// Drawn again once our letters have arrived.
Promise.all([document.fonts.load('600 60px Inter'), document.fonts.load('400 34px Inter')]).then(() => { if (counts) draw(); }, () => {});
