/* A week of applications, as a pile of pages. The limits are the ones written beside it */
(() => {
  const range = $('#many'), pile = $('#pile'), say = $('#weekSay'), all = Array.from({ length: +range.max }, (_, i) => { const p = document.createElement('i'); p.style.setProperty('--n', i); p.style.setProperty('--px', `${(i * 37 % 17) - 8}px`); p.style.setProperty('--pr', `${((i * 53 % 11) - 5) * .55}deg`); return p; });
  pile.replaceChildren(...all);
  const show = () => {
    const n = +range.value, days = Math.ceil(n / 10);
    all.forEach((p, i) => p.classList.toggle('out', i >= n)); $('#manySay').textContent = n;
    say.replaceChildren(Object.assign(document.createElement('b'), { textContent: '₹0. ' }), days === 1 ? 'You could draft all of them in one day, though an idea is better after a night’s sleep.' : `Drafting takes ${days} days at ten a day. Five good ones may do more for you than ${n} quick ones.`);
  };
  range.addEventListener('input', show); show();
})();
