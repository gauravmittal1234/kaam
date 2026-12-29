/* Which visitor are you? Without this file all the answers are shown, one under the other */
(() => {
  const tabs = $$('.me-t button'), parts = tabs.map((t) => $(`#${t.getAttribute('aria-controls')}`));
  const show = (n, isFocused) => { tabs.forEach((t, i) => { t.setAttribute('aria-selected', i === n); t.tabIndex = i === n ? 0 : -1; parts[i].hidden = i !== n; }); if (isFocused) tabs[n].focus(); };
  tabs.forEach((t, i) => { t.addEventListener('click', () => show(i)); t.addEventListener('keydown', (e) => { const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (step) { e.preventDefault(); show((i + step + tabs.length) % tabs.length, true); } }); });
  const from = () => { const n = parts.findIndex((p) => `#${p.id}` === location.hash); return n < 0 ? 0 : n; };
  addEventListener('hashchange', () => show(from())); show(from());
})();
