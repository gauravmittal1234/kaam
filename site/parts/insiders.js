/* Choose a job, and see which of the sample's connections work there */
(() => {
  const box = $('#know'), svg = $('svg', box), jobs = $$('.jobs-k button', box), folk = $$('.folk li', box); let now = jobs[0];
  const draw = () => {
    const r = box.getBoundingClientRect(), a = now.getBoundingClientRect(), x1 = a.right - r.left, y1 = a.top + a.height / 2 - r.top;
    svg.innerHTML = folk.filter((f) => f.classList.contains('in') ).map((f) => { const b = f.getBoundingClientRect(), x2 = b.left - r.left, y2 = b.top + b.height / 2 - r.top, m = (x1 + Math.min(x2, x1 + 130)) / 2; return `<path d="M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}"/>`; }).join('');
    $$('path', svg).forEach((p) => p.style.setProperty('--len', p.getTotalLength()));
  };
  const show = (j) => { now = j; jobs.forEach((b) => b.setAttribute('aria-pressed', b === j)); let n = 0; folk.forEach((f) => { const on = f.dataset.at === j.dataset.at; f.classList.toggle('in', on); n += on; }); $('#knowSay').textContent = n ? `You know ${n === 1 ? 'one person' : `${n} people`} there. Rolish fills in a short note, and you send it.` : 'You know nobody there yet. Then write to the hiring manager, with an idea.'; svg.innerHTML = ''; setTimeout(() => { svg.classList.add('go'); draw(); setTimeout(() => svg.classList.remove('go'), 700); }, still ? 0 : 260); };
  jobs.forEach((j) => j.addEventListener('click', () => show(j))); show(now); new ResizeObserver(draw).observe(box);
})();
