/**
 * The verbs of resumes, and how each is written: "manage", "managed", "managing", "manages".
 * Only a verb on this list is ever rewritten. One that is not known is left to the person, so
 * a sentence is never put on their resume with a word that does not exist.
 */

export type Tense = 'past' | 'now';
export type VerbForm = 'base' | 'past' | 'ing' | 's';

const IRREGULAR: Record<string, string> = {
  begin: 'began',
  bring: 'brought',
  build: 'built',
  buy: 'bought',
  choose: 'chose',
  cut: 'cut',
  do: 'did',
  draw: 'drew',
  drive: 'drove',
  find: 'found',
  get: 'got',
  give: 'gave',
  grow: 'grew',
  hit: 'hit',
  hold: 'held',
  keep: 'kept',
  lead: 'led',
  make: 'made',
  meet: 'met',
  oversee: 'oversaw',
  pay: 'paid',
  put: 'put',
  rebuild: 'rebuilt',
  rewrite: 'rewrote',
  run: 'ran',
  sell: 'sold',
  send: 'sent',
  set: 'set',
  shoot: 'shot',
  speak: 'spoke',
  spend: 'spent',
  take: 'took',
  teach: 'taught',
  undertake: 'undertook',
  win: 'won',
  write: 'wrote',
};
/** The last letter is written twice: "planned", "shipping". */
const DOUBLED = new Set(
  'plan ship run cut set get put hit begin win map tag log debug submit transfer refer control program swap drop stop prep'.split(
    ' ',
  ),
);
const REGULAR =
  'accelerate achieve acquire act adapt add address administer advise align allocate analyse analyze answer apply approve arrange assemble assess assign attend audit author automate boost calculate call capture check clean clear close coach code collaborate collect communicate compile complete compose conceptualise conduct configure consolidate consult contact contribute control convert coordinate correct create curate customise customize debug decrease define deliver demonstrate deploy design develop devise direct discover document double draft edit educate enable engage engineer enhance ensure establish estimate evaluate examine execute expand explain explore facilitate file finalise finalize fix follow forecast formulate gather generate guide handle head hire host identify implement improve increase influence initiate inspect inspire install integrate interview introduce investigate launch lower maintain manage map market measure mentor merge migrate minimise minimize model moderate modernise monitor motivate negotiate obtain onboard open operate optimise optimize order organise organize oversee package perform persuade pilot pitch place plan prepare present prevent price prioritise prioritize process procure produce program promote propose prototype provide publish purchase raise reach reconcile record recruit redesign reduce refactor refer release remove renew repair replace report represent research resolve respond restructure retain review revise save scale schedule scope screen secure serve settle shape ship shorten simplify solve source spearhead standardise standardize start steer streamline strengthen structure study submit supervise supply support surpass survey synthesise tackle tag test track train transfer transform translate trim troubleshoot uncover update upgrade use validate verify visit'.split(
    ' ',
  );

const BASES = [...new Set([...Object.keys(IRREGULAR), ...REGULAR])];

const endsInConsonantY = (word: string) => /[^aeiou]y$/.test(word);
const doubled = (base: string) => (DOUBLED.has(base) ? base + base.at(-1) : base);

export function pastOf(base: string): string {
  const irregular = IRREGULAR[base];
  if (irregular) return irregular;
  if (base.endsWith('e')) return `${base}d`;
  if (endsInConsonantY(base)) return `${base.slice(0, -1)}ied`;
  return `${doubled(base)}ed`;
}
function ingOf(base: string): string {
  if (base.endsWith('e') && !base.endsWith('ee')) return `${base.slice(0, -1)}ing`;
  return `${doubled(base)}ing`;
}
function thirdOf(base: string): string {
  if (endsInConsonantY(base)) return `${base.slice(0, -1)}ies`;
  return /(?:s|sh|ch|x|o)$/.test(base) ? `${base}es` : `${base}s`;
}

const FORMS = new Map<string, { base: string; form: VerbForm }>();
for (const base of BASES) {
  // The past is entered last: "cut" and "set" are read as already done.
  FORMS.set(thirdOf(base), { base, form: 's' });
  FORMS.set(ingOf(base), { base, form: 'ing' });
  FORMS.set(base, { base, form: 'base' });
}
for (const base of BASES) FORMS.set(pastOf(base), { base, form: 'past' });

export const readVerb = (word: string): { base: string; form: VerbForm } | null =>
  FORMS.get(word.toLowerCase()) ?? null;

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** "lead", past, at the start of a line: "Led". */
export const say = (base: string, tense: Tense) => capital(tense === 'past' ? pastOf(base) : base);

/** Words that are as often a thing as something done: "test plans", "sales reports". */
const ALSO_NOUNS = new Set(
  'answer audit boost budget build call check close coach code contact control cut design document double draft drive edit estimate file fix forecast guide head hit host increase interview launch lead log map market measure mentor model open order package pilot pitch place plan present price process produce program prototype purchase raise reach record release repair report research review run save scale schedule scope screen set shape ship source start structure study supply support survey tag take test track train transfer trim update upgrade use visit win'.split(
    ' ',
  ),
);
const ALSO_ING_NOUNS = new Set(
  'accounting advertising auditing billing branding budgeting building coding consulting engineering forecasting handling hiring interviewing marketing mentoring modelling modeling monitoring onboarding operating packaging planning pricing processing programming purchasing recruiting reporting scheduling screening selling sourcing teaching testing tracking training writing'.split(
    ' ',
  ),
);
/** After one of these words comes a thing, so the word before was a verb. */
const THING_NEXT =
  /^(?:the|a|an|all|our|their|its|his|her|my|this|these|new|daily|weekly|monthly|quarterly|various|multiple|different|several|\d[\d,.]*\+?|end-to-end|cross-functional)$/i;
/** After one of these, a word in -ing was a thing itself: "marketing campaigns". */
const NAME_NEXT =
  /^(?:and|&|or|of|for|in|on|at|to|with|as|campaigns?|activit(?:y|ies)|process(?:es)?|teams?|strateg(?:y|ies)|operations?|department|functions?|efforts|materials?|plans?|sessions?|budgets?|work|projects?|programs?|programmes?|tools?|software|systems?|calendar|collaterals?|needs|standards)$/i;

/**
 * The verb a phrase opens with, when it is sure to be one. "Lead generation" and "Marketing
 * campaigns" are things; "Lead a team" and "Marketing the new app" are not.
 */
export function openingVerb(
  phrase: string,
): { base: string; form: VerbForm; rest: string; word: string } | null {
  const match = /^([A-Za-z]+(?:-[a-z]+)?)(,?\s+(\S+).*)?$/s.exec(phrase);
  const word = match?.[1];
  const verb = word ? readVerb(word) : null;
  if (!word || !verb) return null;
  const next = (match[3] ?? '').replace(/[,;.:]+$/, '');
  if (!next && verb.form !== 'past') return null;
  // "Planning, executing and monitoring campaigns": a row of verbs.
  if (match[2]?.startsWith(',')) {
    if (readVerb(next)?.form !== verb.form) return null;
    return { ...verb, word, rest: phrase.slice(word.length) };
  }
  const isThing =
    verb.form === 'ing'
      ? /^of$/i.test(next) ||
        (ALSO_ING_NOUNS.has(word.toLowerCase()) && NAME_NEXT.test(next)) ||
        /^(?:and|&)$/i.test(next)
      : verb.form !== 'past' && ALSO_NOUNS.has(verb.base) && !THING_NEXT.test(next);
  if (isThing) return null;
  return { ...verb, word, rest: phrase.slice(word.length) };
}

/**
 * The same sentence with its later verbs in step with the first: "the team and ensuring
 * quality" becomes "the team and ensured quality". Null when a word cannot be put right by rule.
 */
export function inStep(rest: string, tense: Tense): string | null {
  let isSure = true;
  const isRow = rest.startsWith(',');
  const text = rest.replace(
    /((?:,\s+and|,|\s+and|\s+&)\s+)([A-Za-z]+)(?=\s+(\S+))/g,
    (whole, link: string, word: string, next: string) => {
      const verb = readVerb(word);
      if (!/ing$/i.test(word) && verb?.form !== 'base' && verb?.form !== 's') return whole;
      if (!verb) {
        // "and stunning visuals" or "and evangelising the brand": only a reader can tell.
        if (THING_NEXT.test(next)) isSure = false;
        return whole;
      }
      const isNoun =
        isRow && verb.form === 'ing'
          ? false
          : verb.form === 'ing'
            ? ALSO_ING_NOUNS.has(word.toLowerCase()) && !THING_NEXT.test(next)
            : ALSO_NOUNS.has(verb.base) && !THING_NEXT.test(next);
      if (isNoun || /^of$/i.test(next)) return whole;
      return link + (tense === 'past' ? pastOf(verb.base) : verb.base);
    },
  );
  return isSure ? text : null;
}

/** Words that mean nearly the same, for the same kind of object. Never a bigger claim. */
const NEAR: Record<string, string[]> = {
  achieve: ['reach', 'meet', 'secure'],
  acquire: ['win', 'secure', 'add'],
  analyse: ['study', 'review', 'examine'],
  analyze: ['study', 'review', 'examine'],
  answer: ['resolve', 'handle'],
  arrange: ['organise', 'plan', 'schedule'],
  assess: ['review', 'evaluate', 'check'],
  assist: ['support', 'serve', 'guide'],
  build: ['develop', 'create'],
  check: ['verify', 'review', 'test'],
  clean: ['clear', 'sort'],
  close: ['settle', 'complete', 'finish'],
  collect: ['gather', 'compile', 'record'],
  complete: ['finalise', 'deliver', 'close'],
  conduct: ['run', 'lead', 'hold'],
  coordinate: ['organise', 'arrange', 'run'],
  create: ['build', 'produce', 'develop'],
  deploy: ['release', 'install', 'launch'],
  define: ['set', 'shape', 'draft'],
  deliver: ['complete', 'produce'],
  design: ['create', 'shape', 'plan'],
  develop: ['build', 'create'],
  document: ['record', 'write', 'compile'],
  drive: ['lead', 'steer', 'run'],
  ensure: ['maintain', 'secure'],
  establish: ['start', 'introduce'],
  execute: ['run', 'deliver', 'complete'],
  explain: ['present', 'teach'],
  find: ['source', 'uncover', 'identify'],
  fix: ['resolve', 'repair', 'correct'],
  gather: ['collect', 'compile', 'record'],
  generate: ['produce', 'create', 'gather'],
  grow: ['increase', 'expand', 'raise'],
  handle: ['manage', 'process', 'oversee'],
  guide: ['coach', 'train', 'advise'],
  hire: ['recruit', 'onboard', 'source'],
  identify: ['find', 'uncover', 'discover'],
  implement: ['introduce', 'deploy', 'install'],
  improve: ['strengthen', 'enhance', 'raise'],
  increase: ['grow', 'raise', 'boost'],
  initiate: ['start', 'launch', 'introduce'],
  introduce: ['launch', 'start', 'establish'],
  launch: ['release', 'introduce', 'start'],
  lead: ['head', 'direct', 'manage'],
  maintain: ['manage', 'support'],
  make: ['create', 'build', 'produce'],
  manage: ['oversee', 'run', 'handle'],
  monitor: ['track', 'review', 'check'],
  negotiate: ['settle', 'close'],
  onboard: ['train', 'guide'],
  optimise: ['improve', 'streamline'],
  optimize: ['improve', 'streamline', 'refactor'],
  organise: ['run', 'plan', 'host'],
  organize: ['run', 'plan', 'host'],
  oversee: ['manage', 'supervise', 'direct'],
  perform: ['run', 'complete', 'conduct'],
  plan: ['organise', 'arrange', 'schedule'],
  prepare: ['produce', 'compile', 'draft'],
  present: ['pitch', 'explain', 'report'],
  process: ['handle', 'complete', 'clear'],
  produce: ['create', 'prepare', 'deliver'],
  promote: ['market', 'pitch', 'publish'],
  provide: ['deliver', 'supply', 'give'],
  rebuild: ['redesign', 'overhaul', 'remake'],
  record: ['document', 'log', 'track'],
  recruit: ['hire', 'source', 'onboard'],
  redesign: ['rework', 'rebuild', 'reshape'],
  reduce: ['cut', 'lower', 'trim'],
  report: ['present', 'record', 'compile'],
  research: ['study', 'investigate', 'explore'],
  resolve: ['fix', 'settle', 'close'],
  review: ['check', 'assess', 'examine'],
  run: ['manage', 'lead', 'operate'],
  sell: ['pitch', 'market', 'close'],
  source: ['find', 'procure', 'secure'],
  supervise: ['oversee', 'manage', 'guide'],
  support: ['serve', 'guide'],
  teach: ['train', 'coach', 'guide'],
  test: ['check', 'verify', 'validate'],
  track: ['monitor', 'record', 'measure'],
  train: ['coach', 'teach', 'guide'],
  update: ['revise', 'edit', 'upgrade'],
  use: ['apply'],
  write: ['draft', 'author', 'compose'],
};
const PEOPLE =
  /\b(?:teams?|people|engineers|developers|designers|interns|staff|associates|executives|agents|members|juniors|analysts|squad|crew)\b/i;

export function nearVerbs(base: string, object: string): string[] {
  const head = object.split(/\b(?:for|to|with|using|by|across|in|on|at|and|,)\b/)[0] ?? '';
  if (/^(?:manage|lead|supervise|oversee|head|handle)$/.test(base) && PEOPLE.test(head)) {
    return ['lead', 'manage', 'head', 'supervise'].filter((word) => word !== base).slice(0, 3);
  }
  if (base === 'handle' && /\b(?:quer|complain|issue|ticket|escalation)/i.test(head)) {
    return ['resolve', 'answer', 'settle'];
  }
  if (/^(?:create|develop|make|generate|prepare)$/.test(base) && /\breports?\b/i.test(head)) {
    return ['prepare', 'produce', 'write', 'compile'].filter((word) => word !== base).slice(0, 3);
  }
  if (/^(?:manage|drive|handle)$/.test(base) && /\bbudget/i.test(head)) {
    return ['plan', 'control', 'allocate'];
  }
  if (
    /^(?:build|develop|deliver)$/.test(base) &&
    /\b(?:apps?|features?|modules?|flows?|products?|apis?|releases?)\b/i.test(head)
  ) {
    return [...(NEAR[base] ?? []), 'ship'];
  }
  return NEAR[base] ?? [];
}
/** "lead", said of somebody else now: "leads". */
export const thirdPerson = (base: string) => thirdOf(base);
