/* A week of five days. Each day has a place for everything the limits allow, and fills evenly */
(() => {
  const KINDS = [['p', 'd-pi', 10], ['i', 'd-in', 5], ['r', 'd-re', 10]], bins = $$('#days .day-b'), say = $('#weekSay');
  bins.forEach((bin) => KINDS.forEach(([, c, max]) => { for (let i = 0; i < max; i++) bin.append(Object.assign(document.createElement('i'), { className: c })); }));
  const show = () => {
    const n = {}, on = (k, d) => Math.floor(n[k] / 5) + (d < n[k] % 5 ? 1 : 0);
    KINDS.forEach(([k, c, max]) => {
      n[k] = +$(`#w-${k}`).value; $(`#n-${k}`).textContent = n[k];
      bins.forEach((bin, d) => $$(`.${c}`, bin).forEach((e, i) => e.classList.toggle('on', i >= max - on(k, d))));
    });
    // Monday always holds the most: what does not divide by five goes to the first days.
    say.replaceChildren(Object.assign(document.createElement('b'), { textContent: 'Your busiest day: ' }), `${on('p', 0)} of 10 drafts, ${on('i', 0)} of 5 preparations, ${on('p', 0) + on('r', 0)} of 20 emails. ${n.p > 25 ? 'It fits, though a few good ideas may do more for you than many quick ones.' : 'It fits, with room to think.'}`);
  };
  KINDS.forEach(([k]) => $(`#w-${k}`).addEventListener('input', show)); show();
})();
