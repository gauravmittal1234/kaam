import { skillsNamed } from './skills';
import type { Option, Part } from './types';
import { capital, inStep, nearVerbs, openingVerb, readVerb, say, type Tense } from './verbs';

/**
 * How a line begins, and ways to begin it better. A rewrite is put together from the person's
 * own words and a verb that means the same or less; where that cannot be done by rule, no
 * sentence is offered and the person writes it.
 */

export interface Rewording {
  /** The words that are meant, as places in the line. */
  mark: [number, number];
  options: Option[];
}

const LEAD =
  "(?:i\\s+|i'm\\s+)?(?:(?:was|am|were|is|has been|have been|had been|being)\\s+)?(?:(?:also|actively|closely|mainly|primarily|solely|directly|fully|deeply|currently|extensively|heavily)\\s+)*";
type Kind = 'own' | 'shared';
const WEAK: { pattern: RegExp; kind: Kind; only?: 'verb' | 'known' }[] = (
  [
    [`${LEAD}(?:responsible|accountable|in[- ]?charge)\\s+(?:for|of)\\s+`, 'own'],
    [
      `(?:my\\s+)?(?:key\\s+|main\\s+|core\\s+|daily\\s+|day[- ]to[- ]day\\s+)?(?:duties|responsibilities|responsibility|roles?)\\s+(?:and responsibilities\\s+)?(?:include[sd]?|including|involve[sd]?|was to|is to|were|was|are|is)\\s*:?\\s+`,
      'own',
    ],
    [`${LEAD}(?:tasked|entrusted|charged)\\s+with\\s+`, 'own'],
    [
      `${LEAD}(?:given|assigned|handed)\\s+(?:the\\s+)?(?:responsibility|task|job|duty)\\s+(?:of|for|to)\\s+`,
      'own',
    ],
    [
      `${LEAD}(?:involved|engaged)\\s+(?:in|with)\\s+(?:the\\s+process\\s+of\\s+)?`,
      'shared',
      'known',
    ],
    [`${LEAD}(?:participated|took part|contributed)\\s+(?:in|to)\\s+`, 'shared', 'verb'],
    [`${LEAD}(?:assisted|helped|aided)\\s+(?:in|with)\\s+`, 'shared', 'known'],
    [
      `${LEAD}(?:helped|assisted)\\s+(?:(?:the|my|our)\\s+(?:[\\w-]+\\s+){0,2}team\\s+)?(?:to\\s+|in\\s+)?`,
      'shared',
      'verb',
    ],
    [
      `${LEAD}(?:a\\s+)?(?:part|member)\\s+of\\s+(?:the|a|an)\\s+(?:[\\w-]+\\s+){0,3}team\\s+(?:that|which|who)\\s+`,
      'shared',
      'verb',
    ],
    [`${LEAD}(?:got|had)\\s+(?:the|an)\\s+(?:opportunity|chance)\\s+to\\s+`, 'own', 'verb'],
    [`(?:looked after|took care of|looking after|taking care of)\\s+`, 'own'],
    [`${LEAD}(?:worked|working|work)\\s+(?:on|towards)\\s+`, 'shared'],
    [`${LEAD}(?:worked|working)\\s+in\\s+(?=[\\w-]+ing\\s)`, 'shared', 'verb'],
    [`${LEAD}did\\s+`, 'own', 'known'],
  ] as [string, Kind, ('verb' | 'known')?][]
).map(([source, kind, only]) => ({ pattern: new RegExp(`^${source}`, 'i'), kind, only }));

/** What a thing is, and the verbs that go with it. */
const THINGS: [RegExp, string[]][] = [
  [/\b(?:recruitment|hiring|payroll|onboarding)\b/i, ['run', 'manage', 'handle']],
  [/\b(?:campaigns?|events?|promotions?)\b/i, ['run', 'plan', 'launch']],
  [/\b(?:testing|qa|quality checks?|trials?)\b/i, ['run', 'plan', 'lead']],
  [/\b(?:research|surveys?|interviews|analysis|audits?|studies)\b/i, ['run', 'lead', 'conduct']],
  [
    /\b(?:reports?|presentations?|documentation|documents|mis|statements|proposals|content|scripts?)\b/i,
    ['prepare', 'write', 'produce'],
  ],
  [/\bdesigns?\b/i, ['shape', 'create', 'draft']],
  [/\bprojects?\b/i, ['deliver', 'lead', 'complete']],
  [
    /\b(?:revamp|redesign|migration|rollout|launch|integration|transformation|upgrade)\b/i,
    ['lead', 'deliver', 'plan'],
  ],
  [
    /\b(?:app|apps|application|module|modules|features?|website|site|apis?|dashboards?|page|pages|portal|platform|system|tool|tools|software|backend|frontend|pipeline|bot)\b/i,
    ['build', 'develop', 'deliver'],
  ],
  [
    /\b(?:quer(?:y|ies)|complaints?|tickets?|calls|requests?|escalations?|issues|bugs)\b/i,
    ['resolve', 'handle', 'answer'],
  ],
  [/\b(?:sales|revenue|business development|growth)\b/i, ['drive', 'lead', 'manage']],
  [/\b(?:teams?|staff)\b/i, ['lead', 'manage', 'supervise']],
  [
    /\b(?:operations|inventory|stock|accounts?|logistics|dispatch|region|store|stores|warehouse|branch|clients?|customers?|vendors?|budget|social media|delivery|support|marketing|billing|compliance|p&l|procurement|planning|maintenance|administration|reconciliation|bookkeeping|collections?|quality|relationships?|supply chain)\b/i,
    ['manage', 'run', 'handle'],
  ],
];

/** Verbs that say the person was the one in charge. */
const IN_CHARGE = new Set(['lead', 'manage', 'supervise', 'drive', 'run']);

/** "Worked on" and "helped with" never become "led": only verbs that say no more than they did. */
function modest(verbs: string[], kind: Kind): string[] {
  if (kind === 'own') return verbs;
  const left = verbs.filter((verb) => !IN_CHARGE.has(verb));
  return left.length > 1 ? left : [...left, 'support'];
}

/** Words that are only a tool or a language: "React and Node.js". */
function isOnlyTools(rest: string): boolean {
  const tools = skillsNamed(` ${rest}`);
  if (tools.length === 0) return false;
  // "React and Redux": one name is known, and the rest of a plain list is written as names too.
  const list = rest.split(/\s*(?:,|&|\/|\band\b)\s*/i).filter(Boolean);
  if (list.every((item) => /^[A-Z][\w.+#-]*(?:\s[A-Z][\w.+#-]*)?$/.test(item))) return true;
  let left = rest;
  for (const tool of tools)
    left = left
      .replace(tool, '')
      .replace(new RegExp(tool.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '');
  return (
    !/[a-z]{3,}/i.test(left.replace(/\b(?:and|with|using|technologies|like|as|stack)\b/gi, '')) ||
    /^\W*(?:and|,|&)?\W*$/.test(left)
  );
}

function splitDot(text: string): [string, string] {
  const match = /^(.*?)(\s*\.)?\s*$/s.exec(text);
  return [match?.[1] ?? text, match?.[2] ? '.' : ''];
}

const option = (id: string, label: string, text: string, note?: string): Option => ({
  id,
  label,
  parts: [text],
  ...(note ? { note } : {}),
});

/** The rest of the sentence led by a verb: the verb they used first, then ones close to it. */
function byVerbs(bases: string[], rest: string, dot: string, tense: Tense, kind: Kind): Option[] {
  if (kind === 'own' || /\b(?:team|together)\b/i.test(rest)) {
    return bases
      .slice(0, 4)
      .map((base) => option(base, say(base, tense), `${say(base, tense)}${rest}${dot}`));
  }
  const [own, ...others] = bases;
  if (!own) return [];
  // "Helped build" is not "Built". The first choice says so, and the bigger claim says when.
  return [
    option(
      `${own}-team`,
      `${say(own, tense)}, with the team`,
      `${say(own, tense)}${rest} with the team${dot}`,
    ),
    ...others
      .slice(0, 1)
      .map((base) =>
        option(
          `${base}-team`,
          `${say(base, tense)}, with the team`,
          `${say(base, tense)}${rest} with the team${dot}`,
        ),
      ),
    ...[own, ...others]
      .slice(0, 2)
      .map((base) =>
        option(
          base,
          say(base, tense),
          `${say(base, tense)}${rest}${dot}`,
          'Pick this only if the work was yours.',
        ),
      ),
  ];
}

export function weakOpening(text: string, around: Tense): Rewording | null {
  for (const { pattern, kind, only } of WEAK) {
    const match = pattern.exec(text);
    if (!match) continue;
    const [rest, dot] = splitDot(text.slice(match[0].length).replace(/^to\s+/i, ''));
    if (!rest) continue;
    const mark: [number, number] = [0, match[0].trimEnd().length];

    // "Worked on" and "Helped" say it is over, whatever the other lines of the job do.
    const tense: Tense =
      /\b(?:was|were|been|had|got|did|worked|helped|assisted|aided|participated|contributed|took|looked)\b/i.test(
        match[0],
      )
        ? 'past'
        : around;
    const verb = openingVerb(rest) ?? gerundOf(rest);
    if (verb && verb.form !== 's') {
      // "Helped lead the team" is the true size of it. Any rewrite would claim more.
      if (kind === 'shared' && IN_CHARGE.has(verb.base)) return null;
      const after = inStep(verb.rest, tense);
      if (after === null) return { mark, options: [] };
      return {
        mark,
        options: byVerbs(
          // Their own verb stands, whatever it is. The ones close to it claim no more.
          [
            verb.base,
            ...nearVerbs(verb.base, after).filter((near) => kind === 'own' || !IN_CHARGE.has(near)),
          ],
          after,
          dot,
          tense,
          kind,
        ),
      };
    }
    if (only === 'verb') continue;

    if (isOnlyTools(rest)) {
      const made = (base: string): Option => ({
        id: base,
        label: say(base, tense),
        parts: [
          `${say(base, tense)} `,
          { id: 'w', label: 'what you made', kind: 'words', hint: 'the orders page' },
          ` with ${rest}${dot}`,
        ],
      });
      return { mark, options: [made('build'), made('improve'), made('maintain')] };
    }
    const head = rest.split(/\b(?:of|for|to|with|using|by|across|in|on|at|from)\b/i)[0] ?? rest;
    const found = THINGS.find(([thing]) => thing.test(head))?.[1];
    const verbs = found && modest(found, kind);
    // Without a verb and with a thing we do not know, "Did a great job" is left alone.
    if (!verbs && only === 'known') continue;
    const after = inStep(` ${rest}`, tense);
    if (after === null) return { mark, options: [] };
    if (
      verbs &&
      kind === 'shared' &&
      /(?:assisted|helped|aided|involved|engaged)/i.test(match[0])
    ) {
      return {
        mark,
        options: [
          option('support', say('support', tense), `${say('support', tense)}${after}${dot}`),
          ...byVerbs(
            verbs.filter((base) => base !== 'support'),
            after,
            dot,
            tense,
            kind,
          ).slice(0, 3),
        ],
      };
    }
    if (verbs) return { mark, options: byVerbs(verbs, after, dot, tense, kind) };
    const own: Part[] = [
      { id: 'w', label: 'one word for what you did', kind: 'words', hint: say('plan', tense) },
      `${after}${dot}`,
    ];
    return {
      mark,
      options: [
        // "Worked on" a thing we do not know is not "Led" it: the word is theirs to choose.
        ...(/\b(?:responsib|charge|accountable|owner)/i.test(match[0])
          ? byVerbs(['lead', 'manage'], after, dot, tense, 'own')
          : []),
        { id: 'own', label: 'Another word', parts: own },
      ],
    };
  }
  return null;
}

/** "testing of the app": what was done to what, as "tested the app". */
function gerundOf(rest: string): ReturnType<typeof openingVerb> {
  const match = /^(?:the\s+)?([a-z]+ing)\s+of\s+(.+)$/is.exec(rest);
  const verb = match ? readVerb(match[1] as string) : null;
  return match && verb?.form === 'ing'
    ? { ...verb, word: match[1] as string, rest: ` ${match[2]}` }
    : null;
}

const COMMON =
  /^(?:the|a|an|all|new|various|multiple|different|several|many|payment|website|web|app|application|mobile|system|reports?|dashboard|module|project|testing|data|database|user|users|customer|customers|sales|marketing|design|code|process|processes|training|event|events|campaigns?|vendor|stock|inventory|budget|weekly|monthly|daily)$/i;

/** "The app was developed using React": what was done is said, and not that they did it. */
export function passive(text: string, tense: Tense): Rewording | null {
  const [body, dot] = splitDot(text);
  const match =
    /^((?:[\w&/'-]+\s+){1,7}?)(?:was|were|has been|have been|is|are being|is being)\s+(?:successfully\s+|also\s+)?([a-z]+)\b(.*)$/i.exec(
      body,
    );
  if (!match) return null;
  const subject = (match[1] as string).trim();
  const verb = readVerb(match[2] as string);
  if (
    !verb ||
    verb.form !== 'past' ||
    /^(?:i|we|he|she|they|it|who|which|that|this|there|team)$/i.test(subject)
  )
    return null;
  // A verb already before "was" means the sentence is of another kind.
  if (
    subject
      .split(/\s+/)
      .some(
        (word) =>
          /^(?:which|that|who|and|when|where|by)$/i.test(word) || readVerb(word)?.form === 'past',
      )
  )
    return null;
  const rest = (match[3] as string).replace(/\s+by (?:me|us|our team|my team)\b/i, '');
  if (/^\s+by\b(?!\s+[a-z]+ing\b)/i.test(rest)) return null;
  const [first = '', ...more] = subject.split(' ');
  const object = [
    COMMON.test(first) && first !== first.toUpperCase()
      ? first.toLowerCase()
      : first === 'A'
        ? 'a'
        : first,
    ...more,
  ].join(' ');
  const mark: [number, number] = [
    0,
    (match[1] as string).length +
      match[0].slice((match[1] as string).length).indexOf(match[2] as string) +
      (match[2] as string).length,
  ];
  return {
    mark,
    options: byVerbs(
      [verb.base, ...nearVerbs(verb.base, object).slice(0, 2)],
      ` ${object}${rest}`,
      dot,
      tense,
      'own',
    ),
  };
}

/** A job that is over, told as if it were not: "Manage vendors" or "Managing vendors". */
export function wrongTense(text: string): Rewording | null {
  const [body, dot] = splitDot(text);
  const verb = openingVerb(body);
  if (!verb || verb.form === 'past') return null;
  const after = inStep(verb.rest, 'past');
  const mark: [number, number] = [0, verb.word.length];
  if (after === null) return { mark, options: [] };
  const now = say(verb.base, 'past');
  return { mark, options: [option('past', now, `${now}${after}${dot}`)] };
}

/** The verb a line opens with, in its plain form, or null. */
export const openingOf = (text: string) => openingVerb(text)?.base ?? null;

/** Other verbs for a line that opens like many others. None of those already used often. */
export function otherVerbs(text: string, used: Set<string>): Option[] {
  const [body, dot] = splitDot(text);
  const verb = openingVerb(body);
  if (!verb || (verb.form !== 'past' && verb.form !== 'base')) return [];
  const tense: Tense = verb.form === 'past' ? 'past' : 'now';
  return nearVerbs(verb.base, verb.rest)
    .filter((base) => !used.has(base))
    .slice(0, 3)
    .map((base) => option(base, say(base, tense), `${say(base, tense)}${verb.rest}${dot}`));
}

const FIRST =
  /(?<![\p{L}\d'’])(?:I(?:['’](?:ve|m|d|ll))?|[Mm]y|[Mm]e|[Mm]yself)(?![\p{L}\d/.'’&-])/u;
const NUMERAL =
  /\b(?:phase|type|class|part|level|tier|stage|grade|act|volume|unit|paper|division|group|schedule|mark|world war)\s+I\b/i;

/** "I created a dashboard", "We launched the app". */
export function firstPerson(text: string, tense: Tense): Rewording | null {
  const we = /^(?:we|our team)\s+(?:have\s+|also\s+|successfully\s+)*(?=[a-z])/i.exec(text);
  if (we) {
    const [rest, dot] = splitDot(text.slice(we[0].length));
    const verb = openingVerb(rest);
    if (!verb || verb.form === 'ing') return null;
    return {
      mark: [0, we[0].trimEnd().length],
      options: byVerbs(
        [verb.base, ...nearVerbs(verb.base, verb.rest)],
        verb.rest,
        dot,
        verb.form === 'past' ? 'past' : tense,
        'shared',
      ),
    };
  }
  const match = FIRST.exec(text);
  if (!match || NUMERAL.test(text)) return null;
  const mark: [number, number] = [match.index, match.index + match[0].length];
  const plain = text
    .replace(
      /^I(?:['’]ve|['’]m)?\s+(?:(?:have|had|also|was|am|been|successfully|personally)\s+)*/u,
      '',
    )
    .replace(/(?<![\p{L}\d'’])[Mm]y(?=\s+(?!own\b)[a-z])/gu, 'the');
  const opening = plain === text ? null : openingVerb(plain);
  if (FIRST.test(plain) || (/^I\b/.test(text) && !opening)) return { mark, options: [] };
  if (opening?.form === 'ing') {
    // "I was managing the store".
    const after = inStep(opening.rest, tense);
    return {
      mark,
      options:
        after === null ? [] : [option('plain', 'Without it', say(opening.base, tense) + after)],
    };
  }
  return { mark, options: [option('plain', 'Without it', capital(plain))] };
}
