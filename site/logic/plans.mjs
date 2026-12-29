// What a search needs, week by week, and the least that covers it. The counts and prices come from
// app/src/modules/plans/plans.ts through ../plans.py. Free ones are used first, and start again every
// four weeks. A pass starts in the week something runs short, and runs for its whole weeks.
export function drawWeeks(features, need, weeks, passes) {
  const out = Object.fromEntries(features.map((f) => [f.key, []])), free = {}, waiting = [...passes], running = [], starts = [];
  for (let week = 0; week < weeks; week++) {
    if (week % 4 === 0) for (const f of features) free[f.key] = f.free;
    for (const f of features) out[f.key].push(Array.from({ length: need[f.key] ?? 0 }, () => {
      if (free[f.key] > 0) { free[f.key]--; return 'free'; }
      let pass = running.find((p) => week < p.until && p.left[f.key] > 0);
      if (!pass && waiting.length) {
        const p = waiting.shift(); starts.push(week + 1);
        running.push(pass = { until: week + Math.floor(p.days / 7), left: { ...p.extras } });
      }
      if (!pass || !(pass.left[f.key] > 0)) return 'none';
      pass.left[f.key]--; return 'pass';
    }));
  }
  return { drawn: out, starts };
}

/** Nothing, one short pass, two short ones in turn, or the long one: the cheapest that leaves nothing short. */
export function leastFor({ features, plans }, need, weeks) {
  const [short, long] = plans;
  const tries = [[], [short], [short, short], [long]].map((passes) => ({ passes, price: passes.reduce((n, p) => n + p.price, 0) })).sort((a, b) => a.price - b.price);
  let last;
  for (const { passes, price } of tries) {
    const { drawn, starts } = drawWeeks(features, need, weeks, passes);
    const parts = features.map((f) => {
      const all = drawn[f.key].flat(), n = (kind) => all.filter((x) => x === kind).length;
      return { key: f.key, total: all.length, free: n('free'), pass: n('pass'), none: n('none'), weeks: drawn[f.key] };
    });
    last = { passes, price, parts, starts, short: parts.some((p) => p.none > 0) };
    if (!last.short) return last;
  }
  return last;
}
