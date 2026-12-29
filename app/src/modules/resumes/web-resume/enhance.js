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
  const clamp = (value) => Math.min(1, Math.max(0, value));
  const timers = new Set();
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

  // --- arriving, and counting up -----------------------------------------------------
  const texts = (element) => {
    const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const found = [];
    while (walk.nextNode()) if (/\d/.test(walk.currentNode.nodeValue)) found.push(walk.currentNode);
    return found;
  };
  const written = new Map();
  const count = (element) => {
    for (const node of texts(element)) {
      const whole = node.nodeValue;
      written.set(node, whole);
      const start = performance.now();
      const step = (now) => {
        if (stop.signal.aborted) return;
        const at = 1 - (1 - clamp((now - start) / 1500)) ** 4;
        node.nodeValue =
          at >= 1
            ? whole
            : whole.replace(/\d[\d,]*(?:\.\d+)?/, (found) => {
                const digits = (found.split('.')[1] ?? '').length;
                const value = (Number(found.replaceAll(',', '')) * at).toFixed(digits);
                return found.includes(',') ? Number(value).toLocaleString('en-IN') : value;
              });
        if (at < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  };
  const arrive = new IntersectionObserver(
    (entries) => {
      let order = 0;
      for (const { isIntersecting, target, boundingClientRect, rootBounds } of entries) {
        // Jumped over: it has been passed, so it is there when they come back.
        const isPassed = rootBounds && boundingClientRect.bottom < rootBounds.top;
        if (!isIntersecting && !isPassed) continue;
        arrive.unobserve(target);
        later(() => target.classList.remove('wr-wait'), isPassed ? 0 : Math.min(order, 6) * 70);
        target.classList.add('is-in');
        order += 1;
        if (target.hasAttribute('data-count') && !still && isIntersecting) count(target);
      }
    },
    { root: scroller, rootMargin: '0px 0px -8% 0px' },
  );
  for (const element of all('[data-in], [data-count], [data-draw]')) {
    if (!still && element.hasAttribute('data-in') && boxOf(element).top > seen() * 0.92)
      element.classList.add('wr-wait');
    arrive.observe(element);
  }

  // --- what follows the scroll -------------------------------------------------------
  const tracks = all('[data-track]');
  const passes = all('[data-pass]');
  const parts = all('[data-part]');
  const ways = all('[data-to]');
  const ticks = [];
  let current = null;
  let frame = 0;
  const set = (element, name, value) => element.style.setProperty(name, value.toFixed(4));
  const tick = () => {
    frame = 0;
    const height = seen();
    const whole = (scroller ?? document.documentElement).scrollHeight - height;
    set(root, '--p', whole > 0 ? clamp(scrolled() / whole) : 0);
    for (const track of tracks) {
      const box = boxOf(track);
      set(track, '--t', clamp(-box.top / Math.max(1, box.height - height)));
    }
    for (const pass of passes) {
      const box = boxOf(pass);
      set(pass, '--v', clamp((height - box.top) / (height + box.height)));
    }
    let now = parts[0];
    for (const element of parts) if (boxOf(element).top < height * 0.42) now = element;
    if (whole > 0 && scrolled() >= whole - 2) now = parts.at(-1);
    if (now && now !== current) {
      current = now;
      root.dataset.at = now.dataset.part;
      for (const way of ways) {
        if (way.dataset.to === now.dataset.part) way.setAttribute('aria-current', 'true');
        else way.removeAttribute('aria-current');
      }
    }
    for (const act of ticks) act();
  };
  const ask = () => {
    frame ||= requestAnimationFrame(tick);
  };
  on(scroller ?? window, 'scroll', ask, { passive: true });
  const resized = new ResizeObserver(ask);
  resized.observe(root);

  // --- ways to a part, and copying an address ----------------------------------------
  const goTo = (name) => {
    const target = parts.find((element) => element.dataset.part === name);
    if (!target) return false;
    const gap = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
    scrollTo(scrolled() + boxOf(target).top - gap);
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

  // On paper everything is open.
  on(window, 'beforeprint', () => {
    for (const details of all('details:not([open])')) details.open = true;
  });

  const tools = {
    root,
    scroller,
    still,
    on,
    all,
    boxOf,
    seen,
    scrolled,
    scrollTo,
    goTo,
    clamp,
    set,
  };
  const design = DESIGNS[/\bwr-(\w+)/.exec(root.className)?.[1] ?? ''];
  const act = design?.({ ...tools, later });
  if (act) ticks.push(act);
  tick();

  return () => {
    stop.abort();
    arrive.disconnect();
    resized.disconnect();
    cancelAnimationFrame(frame);
    timers.forEach(clearTimeout);
    for (const [node, whole] of written) node.nodeValue = whole;
    root.classList.remove('is-live', 'is-still');
    for (const element of all('.wr-wait')) element.classList.remove('wr-wait');
  };
}

/** What one design does that the others do not. Each may give back what to do on every scroll. */
const DESIGNS = {
  /** A keynote: the opening lights up word by word, and the results take turns on one stage. */
  launch({ all, boxOf, seen, still, clamp, set }) {
    if (still) return null;
    const words = all('.la-w');
    const opening = all('.la-first')[0];
    const stage = all('.la-stage')[0];
    const panels = stage ? all('.la-panel', stage) : [];
    if (panels.length > 1) stage.classList.add('is-pinned');
    let shown = -1;
    return () => {
      if (opening) {
        const box = boxOf(opening);
        const at = clamp((seen() * 0.9 - box.top) / (box.height + seen() * 0.35));
        words.forEach((word, index) =>
          word.classList.toggle('is-lit', at * words.length > index + 0.2),
        );
      }
      if (panels.length < 2) return;
      const box = boxOf(stage);
      const at = clamp(-box.top / Math.max(1, box.height - seen()));
      set(stage, '--t', at);
      const now = Math.min(panels.length - 1, Math.floor(at * panels.length));
      if (now === shown) return;
      shown = now;
      panels.forEach((panel, index) => {
        panel.classList.toggle('is-now', index === now);
        panel.classList.toggle('is-gone', index < now);
      });
    };
  },
  /** The table: one kind at a time, and the arrows go from row to row. */
  index({ root, on, all }) {
    const choices = all('.ix-choice');
    const groups = all('.ix-group');
    on(root, 'click', (event) => {
      const choice = event.target.closest('.ix-choice');
      if (!choice) return;
      for (const other of choices) other.setAttribute('aria-pressed', String(other === choice));
      for (const group of groups)
        group.hidden = choice.value !== '' && group.dataset.kind !== choice.value;
    });
    on(root, 'keydown', (event) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!step || !event.target.closest('.ix-row > summary')) return;
      const rows = all('.ix-group:not([hidden]) .ix-row > summary');
      const next = rows[rows.indexOf(event.target) + step];
      if (!next) return;
      event.preventDefault();
      next.focus();
    });
  },
  /** The dial: the year follows the page, and pulling the dial moves the page to that year. */
  timeline({ root, on, all, boxOf, seen, scrolled, scrollTo, clamp, set }) {
    const [run] = all('.ti-run');
    const [dial] = all('.ti-dial');
    const [year] = all('.ti-year');
    if (!run || !dial || !year) return null;
    const [input] = all('input', dial);
    const eras = all('[data-start]').map((element) => ({
      element,
      start: Number(element.dataset.start),
      end: Number(element.dataset.end),
      tone: element.dataset.tone,
    }));
    const [from, to] = [Number(input.min), Number(input.max)];
    const shares = () => {
      const line = seen() * 0.42;
      return eras.map((era) => {
        const box = boxOf(era.element);
        return { ...era, top: box.top - line, height: box.height };
      });
    };
    on(input, 'input', () => {
      const wanted = Number(input.value);
      const found = shares();
      const near = (era) => Math.max(era.start - wanted, wanted - era.end, 0);
      const era = found.reduce((best, next) => (near(next) < near(best) ? next : best));
      const part = clamp((era.end - wanted) / Math.max(0.05, era.end - era.start));
      scrollTo(scrolled() + era.top + 2 + part * (era.height - 4), false);
    });
    return () => {
      const found = shares();
      const era = found.findLast((each) => each.top <= 0) ?? found[0];
      const part = clamp(-era.top / era.height);
      const at = era.end - part * (era.end - era.start);
      year.textContent = String(Math.floor(at + 0.0001));
      set(dial, '--at', clamp((at - from) / (to - from)));
      if (document.activeElement !== input) input.value = String(at);
      input.setAttribute('aria-valuetext', year.textContent);
      root.dataset.tone = era.tone;
      for (const each of found)
        each.element.classList.toggle('is-now', each.element === era.element);
    };
  },
  /** Sheets of paper that come to lie on one another, and cut-outs that lean to the pointer. */
  studio({ root, still, on, all, seen, set }) {
    const sheets = all('.st-sheet');
    const [art] = all('.st-art');
    if (art && !still) {
      on(root, 'pointermove', (event) => {
        const box = art.getBoundingClientRect();
        set(art, '--x', (event.clientX - box.left) / box.width - 0.5);
        set(art, '--y', (event.clientY - box.top) / box.height - 0.5);
      });
    }
    // One press turns a cut-out, as one would on a table.
    on(root, 'click', (event) => {
      const piece = event.target.closest('.st-piece');
      if (!piece) return;
      piece.dataset.turn = String((Number(piece.dataset.turn ?? 0) + 1) % 4);
    });
    return () => {
      // A sheet taller than the screen is read to its end before the next one covers it.
      for (const sheet of sheets)
        sheet.style.setProperty('--stick', `${Math.min(0, seen() - sheet.offsetHeight)}px`);
    };
  },
  /** Documentation: a box that finds anything (K or /), two ways to read the data, light or dark. */
  docs({ root, scroller, on, all, goTo }) {
    const [finder] = all('.do-find');
    const [field] = all('.do-find input');
    const items = all('.do-find li');
    let from = null;
    const visible = () => items.filter((item) => !item.hidden);
    const choose = (item) => {
      for (const other of items) other.classList.toggle('is-on', other === item);
      item?.scrollIntoView({ block: 'nearest' });
    };
    const filter = () => {
      const wanted = field.value.trim().toLowerCase();
      for (const item of items) item.hidden = !item.textContent.toLowerCase().includes(wanted);
      choose(visible()[0]);
    };
    const open = () => {
      from = document.activeElement;
      finder.hidden = false;
      field.value = '';
      filter();
      field.focus({ preventScroll: true });
    };
    const close = () => {
      if (finder.hidden) return;
      finder.hidden = true;
      if (from instanceof HTMLElement) from.focus({ preventScroll: true });
    };
    on(root, 'click', (event) => {
      const { target } = event;
      if (target.closest('.do-ask')) open();
      else if (target === finder || target.closest('.do-find li')) close();
      const mode = target.closest('.do-mode');
      if (mode) {
        const isDark = getComputedStyle(root).colorScheme.includes('dark');
        root.style.colorScheme = isDark ? 'light' : 'dark';
      }
      const form = target.closest('.do-form');
      if (form) {
        root.dataset.form = form.value;
        for (const other of all('.do-form'))
          other.setAttribute('aria-pressed', String(other.value === form.value));
      }
    });
    on(field, 'input', filter);
    // In the preview the keys belong to the editor around it, so only the box itself listens.
    on(scroller ? finder : document, 'keydown', (event) => {
      if (finder.hidden) {
        const isTyping = /^(?:INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
        const isK = event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey);
        const isAlone = !event.metaKey && !event.ctrlKey && !event.altKey;
        if (isK || (!isTyping && isAlone && (event.key === '/' || event.key === 'k'))) {
          event.preventDefault();
          open();
        }
        return;
      }
      const shown = visible();
      const at = shown.findIndex((item) => item.classList.contains('is-on'));
      if (event.key === 'Escape') close();
      else if (event.key === 'ArrowDown') choose(shown[Math.min(at + 1, shown.length - 1)]);
      else if (event.key === 'ArrowUp') choose(shown[Math.max(at - 1, 0)]);
      else if (event.key === 'Enter') {
        const way = shown[at]?.firstElementChild;
        close();
        if (way?.dataset.to) goTo(way.dataset.to);
        else way?.click();
      } else if (event.key !== 'Tab') return;
      event.preventDefault();
    });
  },
  /** Tiles: dots that swell under the pointer, and the months of the job that is being read. */
  bento({ root, on, all, boxOf, seen, still }) {
    const field = all('.be-field')[0];
    const dots = field ? all('circle', field) : [];
    if (field && !still) {
      const near = (event) => {
        const box = field.getBoundingClientRect();
        const { width, height } = field.viewBox.baseVal;
        const scale = Math.max(box.width / width, box.height / height);
        const x = (event.clientX - box.right) / scale + width;
        const y = (event.clientY - box.top) / scale;
        for (const dot of dots) {
          const far = Math.hypot(dot.cx.baseVal.value - x, dot.cy.baseVal.value - y);
          dot.style.transform = far < 130 ? `scale(${(1 + (1 - far / 130) * 2.4).toFixed(2)})` : '';
        }
      };
      const tile = field.parentElement;
      on(tile, 'pointermove', near);
      on(tile, 'pointerleave', () => dots.forEach((dot) => (dot.style.transform = '')));
    }
    const jobs = all('.be-job');
    const months = all('.be-months')[0];
    let held = null;
    const show = (at) => {
      if (months) months.dataset.job = at ?? '';
      for (const job of jobs) job.classList.toggle('is-now', job.dataset.job === at);
    };
    on(root, 'pointerover', (event) => {
      const from = event.target.closest('.be-job, .be-months [data-job]');
      held = from?.dataset.job ?? null;
      if (from) show(held);
    });
    // Pressing a month goes to the job it belongs to.
    on(root, 'click', (event) => {
      const at = event.target.closest('.be-months [data-job]')?.dataset.job;
      const job = jobs.find((item) => item.dataset.job === at);
      job?.scrollIntoView({ block: 'center', behavior: still ? 'instant' : 'smooth' });
    });
    return () => {
      if (held !== null || jobs.length === 0) return;
      let now = jobs[0];
      for (const job of jobs) if (boxOf(job).top < seen() * 0.45) now = job;
      show(now.dataset.job);
    };
  },
  /** Two halves: the left one says what the right one is at. */
  quiet({ root, all, scrolled }) {
    const plates = all('.qu-plate');
    let shown = null;
    return () => {
      // At the very top it is the person, however short the page is.
      const at = scrolled() < 8 ? '' : root.dataset.at;
      if (at === shown) return;
      shown = at;
      const now = plates.find((plate) => plate.dataset.for === shown) ?? plates[0];
      for (const plate of plates) plate.classList.toggle('is-now', plate === now);
    };
  },
  /** A kite on its string: it climbs with the scroll, leans to the pointer and loops when pressed. */
  kite({ root, on, all, still, later }) {
    const [scene] = all('.ki-scene');
    const [flyer] = all('.ki-flyer');
    const [string] = all('.ki-string');
    if (!scene || !flyer || !string) return null;
    let [leanX, leanY] = [0, 0];
    const draw = () => {
      const p = Number(root.style.getPropertyValue('--p')) || 0;
      const box = scene.getBoundingClientRect();
      // How much of the picture's own width is seen: it is cut at the sides on a phone.
      const half = Math.min(1440, (box.width / Math.max(1, box.height)) * 900) / 2;
      const isWide = half > 400;
      const sway = Math.sin(p * Math.PI * 5);
      const x = 720 + half * (isWide ? 0.56 + sway * 0.16 : 0.56 + sway * 0.24) + leanX * 40;
      const y = (isWide ? 330 : 492) - Math.min(1, p * 2.2) * (isWide ? 60 : 250) + leanY * 26;
      flyer.setAttribute(
        'transform',
        `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${isWide ? 1 : 0.66})`,
      );
      const hand = 604 + p * 900;
      string.setAttribute(
        'd',
        `M742 ${hand.toFixed(1)}Q${(742 + (x - 742) * 0.62).toFixed(1)} ${(hand - (hand - y) * 0.2).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`,
      );
    };
    if (!still) {
      on(root, 'pointermove', (event) => {
        const box = root.getBoundingClientRect();
        leanX = (event.clientX - box.left) / box.width - 0.5;
        leanY = event.clientY / innerHeight - 0.5;
        requestAnimationFrame(draw);
      });
      on(flyer, 'click', () => {
        flyer.classList.add('is-looping');
        later(() => flyer.classList.remove('is-looping'), 1500);
      });
    }
    return draw;
  },
  /** The years as bars: the pointer reads off the year, and the bars under it stay lit. */
  numbers({ on, all, clamp, set }) {
    const [years] = all('.nu-years');
    const [when] = all('.nu-when');
    if (!years || !when) return null;
    const [first, last] = [Number(years.dataset.from), Number(years.dataset.to)];
    const rows = all('.nu-row', years);
    on(years, 'pointermove', (event) => {
      const box = when.parentElement.getBoundingClientRect();
      const at = clamp((event.clientX - box.left) / box.width);
      const year = first + at * (last - first);
      set(when, '--at', at);
      when.firstElementChild.textContent = String(Math.min(last - 1, Math.floor(year)));
      years.classList.add('is-read');
      for (const row of rows)
        row.classList.toggle(
          'is-on',
          Number(row.dataset.from) <= year && year <= Number(row.dataset.to),
        );
    });
    on(years, 'pointerleave', () => years.classList.remove('is-read'));
    return null;
  },
};
