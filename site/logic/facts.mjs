// The facts of one sample: a person, a company and the idea between them. The build has the same list in
// pages.py, for the sample a visitor sees first; pages.test.mjs holds the two together.
export function factsOf(data, work, company) {
  const p = data.people[work], c = data.companies[company], x = data.pitches[`${work}.${company}`];
  return {
    who: p.who, whoFirst: p.who.split(' ')[0], job: p.job, was0: p.was[0], was1: p.was[1],
    l0: p.lines[0], l1: p.lines[1], l2: p.lines[2], fact: p.lines[x.line], skills: p.skills, cut: p.cut,
    company: c.name, letter: c.name[0], what: c.what, to: c.to, toFirst: c.to.split(' ')[0],
    role: x.role, post: x.post, title: x.title, titleLow: x.title[0].toLowerCase() + x.title.slice(1), noticed: x.noticed, first: x.first, before: x.before,
    o1: x.opts[0][0], o1w: x.opts[0][1], o2: x.opts[1][0], o2w: x.opts[1][1], pick: x.pick[0], why: x.pick[1],
    p1: x.plan[0], p2: x.plan[1], p3: x.plan[2], measure: x.measure, guard: x.guard, q: x.q, line: x.line,
  };
}
