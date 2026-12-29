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
  /** On a phone every result is closed at first, so that the first screen names several. */
  cases({ root, all }) {
    if (root.clientWidth <= 760) for (const each of all('.cs-cases details')) each.open = false;
    return null;
  },
  /** One minute or five: the page folds to what fits a screen, and each job opens by itself. */
  brief({ root, on, all }) {
    const jobs = all('details');
    const read = (mode) => {
      root.dataset.read = mode;
      for (const job of jobs) job.open = mode === 'five';
      for (const button of all('.br-switch [data-read]'))
        button.setAttribute('aria-pressed', String(button.dataset.read === mode));
    };
    read('one');
    on(root, 'click', (event) => {
      const wanted = event.target.closest('button[data-read]')?.dataset.read;
      if (wanted) read(wanted);
    });
    return (thing) => {
      const job = thing.closest('details');
      if (job) job.open = true;
      return false;
    };
  },
  /**
   * The map: one stretch is open at a time. Press it, drag along the years, or use the arrows. On a
   * narrow screen a short job is a thin bar, so the nearest one to the finger is the one meant.
   */
  career({ on, all, boxOf, seen, show }) {
    const [map] = all('.cr-map');
    const panels = all('.cr-panel');
    if (!map || panels.length < 2) return null;
    const stops = panels.map((panel) => ({
      panel,
      bar: map.querySelector(`[data-to="${panel.dataset.part}"]`),
    }));
    let open = -1;
    const choose = (index) => {
      open = index;
      stops.forEach(({ panel, bar }, each) => {
        panel.hidden = each !== index;
        if (each === index) bar?.setAttribute('aria-current', 'true');
        else bar?.removeAttribute('aria-current');
      });
      for (const button of all('[data-step]'))
        button.disabled = !stops[index + Number(button.dataset.step)];
    };
    const first = stops.findIndex(({ panel }) => panel.hasAttribute('data-first'));
    choose(Math.max(0, first));

    const under = (event) => {
      const far = ({ bar }) => {
        const box = bar?.getBoundingClientRect();
        if (!box) return Infinity;
        const x = Math.max(box.left - event.clientX, event.clientX - box.right, 0);
        const y = Math.max(box.top - event.clientY, event.clientY - box.bottom, 0);
        return Math.hypot(x, y);
      };
      const nearest = stops.reduce((best, next) => (far(next) < far(best) ? next : best));
      return stops.indexOf(nearest);
    };
    let isHeld = false;
    const [years] = all('.cr-years');
    on(years, 'pointerdown', (event) => {
      isHeld = event.button === 0;
      if (isHeld) choose(under(event));
    });
    on(years, 'pointermove', (event) => {
      if (isHeld && event.buttons) choose(under(event));
    });
    on(window, 'pointerup', () => (isHeld = false));
    on(map.closest('.cr-career'), 'click', (event) => {
      const step = event.target.closest('[data-step]');
      if (step) choose(open + Number(step.dataset.step));
    });
    on(map, 'keydown', (event) => {
      const step = { ArrowRight: -1, ArrowLeft: 1 }[event.key];
      if (!step || !stops[open + step]) return;
      event.preventDefault();
      choose(open + step);
      stops[open].bar?.focus({ preventScroll: true });
    });
    return (thing) => {
      const index = stops.findIndex(({ panel }) => panel.contains(thing));
      if (index < 0) return false;
      choose(index);
      // The map stays in sight above what it opened.
      const { top, height } = boxOf(map);
      if (top < 0 || top + height > seen() - 200) show(map);
      return true;
    };
  },
};
