/**
 * What moves on a web resume. The page is whole without this file: it is put into the page as it
 * stands (with the page's own nonce) and the editor's preview runs the very same code. It reads
 * data attributes and never adds words. No library, nothing fetched, nothing counted or sent.
 *
 * `scroller`: the box the page scrolls in. Null when it is the window.
 */
export function enhance(root, { scroller = null } = {}) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stop = new AbortController();
  const on = (target, type, act, more) =>
    target.addEventListener(type, act, { signal: stop.signal, ...more });
  const all = (selector, from = root) => [...from.querySelectorAll(selector)];
  const timers = new Set();
  let reveal = () => false;
  const later = (act, wait) => timers.add(setTimeout(act, wait));

  root.classList.add('is-live');
  if (still) root.classList.add('is-still');

  /** The height of what is seen, and where a part stands in it. The preview is drawn smaller. */
  const seen = () => (scroller ? scroller.clientHeight : innerHeight);
  const boxOf = (element) => {
    const box = element.getBoundingClientRect();
    if (!scroller) return { top: box.top, height: box.height };
    const frame = scroller.getBoundingClientRect();
    const scale = frame.height / scroller.offsetHeight || 1;
    return { top: (box.top - frame.top) / scale, height: box.height / scale };
  };
  const scrolled = () => (scroller ? scroller.scrollTop : scrollY);
  const scrollTo = (top, isSmooth = true) =>
    (scroller ?? window).scrollTo({ top, behavior: isSmooth && !still ? 'smooth' : 'instant' });

  // --- what follows the scroll -------------------------------------------------------
  const parts = all('[data-part]');
  const ways = all('[data-spy] [data-to]');
  // Only the parts that a list of parts leads to: the one being read is marked there.
  const named = new Set(ways.map((way) => way.dataset.to));
  let current = null;
  let frame = 0;
  const tick = () => {
    frame = 0;
    const height = seen();
    const whole = (scroller ?? document.documentElement).scrollHeight - height;
    let now = null;
    for (const element of parts)
      if (named.has(element.dataset.part) && boxOf(element).top < height * 0.42) now = element;
    if (whole > 0 && scrolled() >= whole - 2)
      now = parts.findLast((element) => named.has(element.dataset.part));
    if (now && now !== current) {
      current = now;
      for (const way of ways) {
        if (way.dataset.to === now.dataset.part) way.setAttribute('aria-current', 'true');
        else way.removeAttribute('aria-current');
      }
    }
  };
  const ask = () => {
    frame ||= requestAnimationFrame(tick);
  };
  on(scroller ?? window, 'scroll', ask, { passive: true });
  const resized = new ResizeObserver(ask);
  resized.observe(root);

  // --- ways to a part, and copying an address ----------------------------------------
  /** Anything on the page, brought into sight below its own margin. */
  const show = (element) => {
    const gap = Number.parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
    scrollTo(scrolled() + boxOf(element).top - gap);
  };
  const goTo = (name) => {
    const target = parts.find((element) => element.dataset.part === name);
    if (!target) return false;
    // A layout that keeps a part folded or behind another opens it first.
    if (!reveal(target)) show(target);
    return true;
  };
  on(root, 'click', (event) => {
    const way = event.target.closest('[data-to]');
    if (way && goTo(way.dataset.to)) {
      event.preventDefault();
      if (!scroller) history.replaceState(null, '', `#${way.dataset.to}`);
    }
    const copy = event.target.closest('[data-copy]');
    if (copy && navigator.clipboard) {
      const label = copy.textContent;
      navigator.clipboard.writeText(copy.dataset.copy).then(
        () => {
          copy.textContent = 'Copied';
          later(() => (copy.textContent = label), 1600);
        },
        () => {},
      );
    }
  });

  // --- one skill, and every line that shows it ----------------------------------------
  const [bar] = all('.wr-lens');
  let lens = null;
  let lit = [];
  let place = 0;
  const shows = (element, key) => (element.dataset.shows ?? '').split(' ').includes(key);
  const goToLine = (index) => {
    place = (index + lit.length) % lit.length;
    lit.forEach((line, each) => line.classList.toggle('is-place', each === place));
    for (const said of all('[data-of]', bar)) {
      said.hidden = said.dataset.of !== lens;
      said.querySelector('[data-place]').textContent = String(place + 1);
    }
    const line = lit[place];
    reveal(line);
    const { top, height } = boxOf(line);
    if (top < 80 || top + height > seen() - 90) scrollTo(scrolled() + top - seen() * 0.35);
  };
  const look = (key) => {
    lens = key;
    root.classList.toggle('is-lens', key !== null);
    for (const element of all('[data-shows]'))
      element.classList.toggle('is-lit', key !== null && shows(element, key));
    for (const term of all('[data-term]'))
      term.classList.toggle('is-term', term.dataset.term === key);
    for (const each of all('[data-lens]')) {
      if (each.dataset.lens === key) each.setAttribute('aria-current', 'true');
      else each.removeAttribute('aria-current');
    }
    lit = key === null ? [] : all('[data-line]').filter((line) => shows(line, key));
    if (!bar) return;
    bar.hidden = lit.length === 0;
    bar.querySelector('[data-next]').hidden = lit.length < 2;
  };
  on(root, 'click', (event) => {
    const choice = event.target.closest('[data-lens]');
    if (choice) {
      event.preventDefault();
      const key = choice.dataset.lens;
      if (key === lens) return look(null);
      // The line beside the skill that was pressed comes first, if there is one.
      const near = choice.closest('[data-holds]');
      look(key);
      const from = near ? lit.findIndex((line) => near.contains(line)) : 0;
      if (lit.length > 0) goToLine(Math.max(0, from));
    } else if (event.target.closest('[data-next]')) goToLine(place + 1);
    else if (event.target.closest('[data-clear]')) look(null);
  });
  on(root, 'keydown', (event) => {
    if (event.key === 'Escape' && lens !== null) look(null);
  });

  // On paper everything is open.
  on(window, 'beforeprint', () => {
    for (const details of all('details:not([open])')) details.open = true;
  });

  const tools = { root, scroller, on, all, boxOf, seen, scrolled, scrollTo, show, goTo };
  const design = DESIGNS[/\bwr-(\w+)/.exec(root.className)?.[1] ?? ''];
  // A layout may give back what brings a hidden thing out. It answers whether it moved the page.
  reveal = design?.(tools) ?? reveal;
  tick();

  return () => {
    stop.abort();
    resized.disconnect();
    cancelAnimationFrame(frame);
    timers.forEach(clearTimeout);
    look(null);
    root.classList.remove('is-live', 'is-still');
  };
}

/** What one layout does that the others do not. */
const DESIGNS = {
  /** One minute shows the board alone. Whatever leads into the story unfolds it first. */
  brief({ root, on, all, scrollTo }) {
    const read = (mode) => {
      root.dataset.read = mode;
      for (const button of all('.br-switch [data-read]'))
        button.setAttribute('aria-pressed', String(button.dataset.read === mode));
    };
    // An address that names a part of the story opens it.
    read(location.hash.length > 1 ? 'five' : 'one');
    on(root, 'click', (event) => {
      const wanted = event.target.closest('button[data-read]')?.dataset.read;
      if (!wanted) return;
      read(wanted);
      const [board] = all('.br-board');
      scrollTo(wanted === 'one' ? 0 : board.offsetTop + board.offsetHeight - 160);
    });
    return (thing) => {
      if (thing.closest('.br-story')) read('five');
      return false;
    };
  },
  /** What is folded opens when something in it is looked for. */
  document() {
    return (thing) => {
      const folded = thing.closest('details');
      if (folded) folded.open = true;
      return false;
    };
  },
  /** The marker on the small map glides to the job being read. */
  career({ on, all, boxOf, seen, scroller }) {
    const [marker] = all('[data-marker]');
    const stops = all('[data-stop]');
    if (!marker || stops.length < 2) return null;
    let last = null;
    const move = () => {
      const line = seen() * 0.45;
      const now = stops.findLast((stop) => boxOf(stop).top < line) ?? stops[0];
      if (now === last) return;
      last = now;
      marker.style.setProperty('--at', now.dataset.stop);
    };
    on(scroller ?? window, 'scroll', move, { passive: true });
    move();
    return null;
  },
};
