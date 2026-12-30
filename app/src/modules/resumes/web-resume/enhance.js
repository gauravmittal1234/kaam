/**
 * What moves on a web resume. The page is whole without this file: it is put into the page as it
 * stands (with the page's own nonce) and the editor's preview runs the very same code. It reads
 * data attributes and writes only what stands in them. No library, nothing fetched, nothing
 * counted or sent.
 *
 * `scroller`: the box the page scrolls in. Null when it is the window.
 * `story`: one to lie open from the start, in the editor. `read` keeps how far it was scrolled.
 */
export function enhance(root, { scroller = null, story: first = null, read: kept = {} } = {}) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stop = new AbortController();
  const on = (target, type, act, more) =>
    target.addEventListener(type, act, { signal: stop.signal, ...more });
  const all = (selector, from = root) => [...from.querySelectorAll(selector)];

  root.classList.add('is-live');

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
  const show = (element) => {
    const gap = Number.parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
    scrollTo(scrolled() + boxOf(element).top - gap);
  };

  // --- the way to a part, and which one is being read ----------------------------------
  const parts = all('[data-part]');
  const ways = all('[data-spy] [data-to]');
  const named = parts.filter((element) =>
    ways.some((way) => way.dataset.to === element.dataset.part),
  );
  let frame = 0;
  let current = null;
  const tick = () => {
    frame = 0;
    const line = seen() * 0.42;
    const now = named.findLast((element) => boxOf(element).top < line) ?? null;
    if (now === current) return;
    current = now;
    for (const way of ways) {
      if (now && way.dataset.to === now.dataset.part) way.setAttribute('aria-current', 'true');
      else way.removeAttribute('aria-current');
    }
  };
  on(
    scroller ?? window,
    'scroll',
    () => {
      frame ||= requestAnimationFrame(tick);
    },
    { passive: true },
  );
  on(root, 'click', (event) => {
    const way = event.target.closest('[data-to]');
    const target = way && parts.find((element) => element.dataset.part === way.dataset.to);
    if (!target) return;
    event.preventDefault();
    show(target);
    if (!scroller) history.replaceState(null, '', `#${way.dataset.to}`);
  });

  // --- a story over the page -----------------------------------------------------------
  const told = all('[data-told]');
  let open = null;
  let opener = null;
  /** `isMoved`: another one takes its place, so the page and its address stay as they are. */
  const close = (isMoved = false) => {
    if (!open) return;
    const was = open;
    open = null;
    was.classList.remove('is-open', 'is-within');
    if (was.open) was.close();
    if (isMoved) return;
    if (scroller) scroller.style.removeProperty('overflow');
    else {
      document.documentElement.style.removeProperty('overflow');
      history.replaceState(null, '', location.pathname + location.search);
    }
    opener?.focus({ preventScroll: true });
    opener = null;
  };
  /** `isQuiet`: it does not take the keyboard from whoever is typing. */
  const read = (name, isQuiet = false) => {
    const story = told.find((each) => each.dataset.told === name);
    if (!story) return false;
    close(true);
    open = story;
    story.classList.add('is-open');
    if (scroller) {
      story.classList.add('is-within');
      story.style.setProperty('--at-top', `${scrolled()}px`);
      scroller.style.setProperty('overflow', 'hidden');
      // Opened this way it leaves the keyboard where it is.
      story.setAttribute('open', '');
    } else {
      document.documentElement.style.setProperty('overflow', 'hidden');
      // It stands open in the page for a visitor without this script.
      story.removeAttribute('open');
      story.showModal();
      history.replaceState(null, '', `#${name}`);
    }
    story.scrollTop = 0;
    if (!isQuiet) story.querySelector('[data-close]').focus({ preventScroll: true });
    return true;
  };
  on(root, 'click', (event) => {
    const choice = event.target.closest('[data-story]');
    if (choice) {
      if (!open) opener = choice;
      if (read(choice.dataset.story)) event.preventDefault();
    } else if (event.target.closest('[data-close]')) close();
  });
  on(root, 'keydown', (event) => {
    if (event.key !== 'Escape' || !open) return;
    event.preventDefault();
    close();
  });
  for (const story of told) {
    // The browser's own way to close one, such as "back" on a phone.
    on(story, 'cancel', (event) => {
      event.preventDefault();
      close();
    });
  }
  const follow = () => location.hash.length > 1 && read(location.hash.slice(1));
  if (first && read(first, true)) {
    open.classList.add('is-still');
    if (kept.name === first) open.scrollTop = kept.top;
    on(open, 'scroll', (event) =>
      Object.assign(kept, { name: first, top: event.target.scrollTop }),
    );
  }
  if (!scroller) {
    follow();
    on(window, 'hashchange', follow);
  }

  // --- finding lines of work -----------------------------------------------------------
  for (const scope of all('[data-filter]')) {
    const lines = all('[data-line]', scope);
    const groups = all('[data-group]', scope);
    const chosen = { job: null, skill: null, numbers: false, words: '' };
    const [said] = all('[data-said]', scope);
    const [reset] = all('[data-all]', scope);
    const [none] = all('[data-none]', scope);
    const run = (isAsked) => {
      const { job, skill, numbers, words } = chosen;
      const isOn = Boolean(job || skill || numbers || words);
      // What was asked for is never behind a fold.
      scope.classList.toggle('is-chosen', isOn);
      let count = 0;
      for (const group of groups) {
        const inside = lines.filter((line) => group.contains(line));
        // A word in the name of a job or its company shows all of that job.
        const isNamed = group.firstElementChild?.textContent.toLowerCase().includes(words);
        let shown = 0;
        for (const line of inside) {
          const fits =
            (!skill || (line.dataset.shows ?? '').split(' ').includes(skill)) &&
            (!numbers || line.dataset.number !== undefined) &&
            (isNamed || line.textContent.toLowerCase().includes(words));
          line.hidden = !fits;
          if (fits) shown += 1;
        }
        group.hidden =
          (job !== null && group.dataset.group !== job) ||
          (isOn && shown === 0 && !(job && inside.length === 0));
        if (!group.hidden) count += shown;
      }
      for (const button of all('[data-job]', scope))
        button.setAttribute('aria-pressed', String(button.dataset.job === job));
      for (const button of all('[data-skill]', scope))
        button.setAttribute('aria-pressed', String(button.dataset.skill === skill));
      for (const button of all('[data-numbers]', scope))
        button.setAttribute('aria-pressed', String(numbers));
      if (said) {
        const { one, many } = said.dataset;
        const isSaid = isOn || said.dataset.said === 'always';
        said.textContent = isSaid ? `${count} ${count === 1 ? one : many}` : '';
      }
      if (reset) reset.hidden = !isOn;
      if (none) none.hidden = groups.some((group) => !group.hidden);
      if (isAsked) {
        const [first] = groups.filter((group) => !group.hidden);
        const place = scope.querySelector('[data-search]')?.closest('[data-part]') ?? first;
        if (place) show(place);
      }
    };
    on(scope, 'click', (event) => {
      const button = event.target.closest('[data-job], [data-skill], [data-numbers], [data-all]');
      if (!button) return;
      const { job, skill, numbers } = button.dataset;
      if (job) Object.assign(chosen, { job: chosen.job === job ? null : job, skill: null });
      else if (skill)
        Object.assign(chosen, { skill: chosen.skill === skill ? null : skill, job: null });
      else if (numbers !== undefined) chosen.numbers = !chosen.numbers;
      else {
        Object.assign(chosen, { job: null, skill: null, numbers: false, words: '' });
        for (const field of all('[data-search]', scope)) field.value = '';
      }
      // What was pressed may stand far from the lines it chooses.
      const isFar = !button.closest('[data-part]')?.contains(groups[0] ?? null);
      run(isFar && (chosen.job !== null || chosen.skill !== null));
    });
    on(scope, 'input', (event) => {
      if (!event.target.closest('[data-search]')) return;
      chosen.words = event.target.value.trim().toLowerCase();
      run(false);
    });
    run(false);
  }

  // The other lines of an older job, on a phone.
  for (const button of all('[data-more]')) {
    const more = button.textContent;
    on(button, 'click', () => {
      const isOpen = button.closest('[data-group]').classList.toggle('is-unfolded');
      button.setAttribute('aria-expanded', String(isOpen));
      button.textContent = isOpen ? button.dataset.less : more;
    });
  }

  // On paper everything is open, and no story lies over the page.
  on(window, 'beforeprint', () => {
    close();
    for (const details of all('details:not([open])')) details.open = true;
  });

  tick();

  return () => {
    close(true);
    scroller?.style.removeProperty('overflow');
    stop.abort();
    cancelAnimationFrame(frame);
    root.classList.remove('is-live');
  };
}
