/* A mistyped address: the pages whose own address or name is nearest to it. Worked out here; nothing is sent */
(() => {
  const ALL = /*PAGES*/null, plain = (w) => w.toLowerCase().replace(/\.html$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const pairs = (w) => { const s = ` ${w} `, out = new Set(); for (let i = 0; i < s.length - 1; i += 1) out.add(s.slice(i, i + 2)); return out; };
  const alike = (a, b) => { const x = pairs(a), y = pairs(b); let same = 0; x.forEach((p) => { same += y.has(p); }); return (2 * same) / (x.size + y.size); };
  let path = location.pathname; try { path = decodeURIComponent(path); } catch { /* as it stands */ }
  const asked = plain(path.slice(0, 200)), last = plain(path.slice(0, 200).replace(/\/+$/, '').split('/').pop());
  if (!asked || asked === '404') return;
  const near = ALL.map(([to, name, what]) => ({ to, name, what, score: Math.max(...[plain(to), plain(to.split('/').filter(Boolean).pop()), plain(name)].flatMap((w) => [alike(asked, w), alike(last, w)])) })).filter((p) => p.score > .45).sort((a, b) => b.score - a.score).slice(0, 3);
  if (!near.length) return;
  const h = document.createElement('h2'), ul = document.createElement('ul'); h.textContent = near.length > 1 ? 'Was it one of these?' : 'Was it this one?'; $('#nearL').append(h, ul);
  ul.append(...near.map(({ to, name, what }) => { const li = document.createElement('li'), a = document.createElement('a'), b = document.createElement('b'), s = document.createElement('span'); a.href = to; b.textContent = name; s.textContent = what; a.append(b, s); li.append(a); return li; }));
  $('#near').hidden = false;
})();
