import { hasFigure } from '../figures';
import type { Blank, Family, Option, Part } from './types';

/**
 * Which number a line is missing, read from what the line is about. Each topic offers two to
 * four measures as a sentence with blanks. The blanks are always empty: a figure is never
 * suggested, guessed or worked out. A line that fits no topic gets no finding.
 */

export interface Missing {
  title: string;
  options: Option[];
}

const n = (label: string, id = 'a'): Blank => ({ id, label, kind: 'number' });
const w = (label: string, hint: string, id = 'w'): Blank => ({ id, label, kind: 'words', hint });
const people = (id = 'a'): Part => ({ of: id, one: ' person', many: ' people' });

const PERSONS =
  '(?:software |sales |support |junior |senior |new |field |store |store managers|floor )*(?:engineers|developers|designers|interns|analysts|associates|executives|agents|employees|members|juniors|students|volunteers|staff|reps|representatives|people|freshers|trainees|managers|writers|teachers|workers|drivers|technicians|joiners|joinees|hires|testers|recruiters|nurses|teammates)';

/** The sentence without its full stop, and the full stop. */
function bare(text: string): { body: string; dot: string } {
  const match = /^(.*?)(\s*\.)?\s*$/s.exec(text);
  return { body: match?.[1] ?? text, dot: match?.[2] ? '.' : '' };
}

/** A few words for the button; the blank itself keeps the whole question as its name. */
const SHORT: Record<string, string> = {
  'How many people': 'People',
  'How many teams': 'Teams',
  'How many a day': 'A day',
  'How many a month': 'A month',
  'How many a year': 'A year',
  'How many sessions': 'Sessions',
  'How many events': 'Events',
  'How many campaigns': 'Campaigns',
  'How many tests': 'Tests',
};

class Line {
  readonly body: string;
  readonly dot: string;
  constructor(readonly text: string) {
    const { body, dot } = bare(text);
    this.body = body;
    this.dot = dot;
  }
  /** Said at the end. */
  tail(id: string, label: string, ...clause: Part[]): Option {
    return { id, label, parts: tidy([this.body, ...clause, this.dot]) };
  }
  /** Said at a place in the sentence. */
  at(place: number, id: string, label: string, ...clause: Part[]): Option {
    return {
      id,
      label,
      parts: tidy([this.body.slice(0, place), ...clause, this.body.slice(place) + this.dot]),
    };
  }
  /**
   * Where a count goes: before "new vendors" in "Onboarded new vendors". Null when the things
   * counted are already named by "the" or "a".
   */
  count(verbs: string, things: string): { at: number; end: number; rest: string } | null {
    const match = new RegExp(
      `^((?:.*?\\b)?(?:${verbs})\\s+)((?:(?!(?:the|a|an|all|our|my|their|and|with|for|of|on|in|to|by|from|through|using|each|every|both|its|his|her)\\b)[\\w&/'-]+\\s+){0,3}?(?:${things}))\\b(?![-'])(.*)$`,
      'is',
    ).exec(this.body);
    if (!match) return null;
    const start = (match[1] as string).length;
    return { at: start, end: start + (match[2] as string).length, rest: match[3] as string };
  }
  /** "Onboarded [__] new vendors [a month]". */
  counted(
    place: { at: number; end: number; rest: string },
    id: string,
    label: string,
    every?: string,
  ): Option {
    const isTimed = /\b(?:daily|weekly|monthly|per|every|each|a (?:day|week|month|year))\b/i.test(
      this.body,
    );
    return {
      id,
      label: SHORT[label] ?? label,
      parts: tidy([
        this.body.slice(0, place.at),
        n(label),
        ` ${this.body.slice(place.at, place.end)}`,
        every && !isTimed ? ` ${every}` : '',
        place.rest + this.dot,
      ]),
    };
  }
}
const tidy = (parts: Part[]) => parts.filter((part) => part !== '');

/** Where the thing that was changed ends: "Improved conversion| by rebuilding the form". */
function objectEnd(body: string, from: number): number {
  const after = body.slice(from);
  const match =
    /\s+(?:by|through|via|using|after|while|which|that|resulting|leading|when|when|during|for|across|with|within|at|over|in|on|under|among|amongst|between|from|where|so)\b|\s+to\s+(?=[a-z]+\b(?!\s*$))|\s+and\s+(?=[a-z]+ed\b|cut\b|built\b|grew\b|led\b|made\b|ran\b|brought\b)|\s*[,;:(]/i.exec(
      after,
    );
  if (!match) return body.length;
  // "return on investment", "time to market", "time to hire" are one name.
  if (
    /\b(?:return|time|speed|days|cost)$/i.test(after.slice(0, match.index)) &&
    /^\s+(?:on|to|in)\b/i.test(match[0])
  ) {
    const next = objectEnd(body, from + match.index + match[0].length + 1);
    return next;
  }
  return from + match.index;
}

const START =
  '(?:^|\\b(?:and|that|which|has|have|had|also|successfully|significantly|further|then)\\s+|[,;]\\s*)';
const UP = new RegExp(
  `${START}(?:successfully |significantly |greatly |consistently )?(improved|increased|grew|boosted|raised|enhanced|expanded|scaled|maximi[sz]ed|accelerated|strengthened|improve|increase|grow|boost|raise)\\s+`,
  'i',
);
const DOWN = new RegExp(
  `${START}(?:successfully |significantly |greatly |consistently )?(reduced|decreased|lowered|cut|minimi[sz]ed|shortened|trimmed|slashed|brought down|reduce|lower|minimi[sz]e)\\s+`,
  'i',
);

const TIME =
  /\b(?:times?|turnaround|tat|latency|delays?|downtime|cycle|duration|wait|waiting|lead time|backlog)\b/i;
const MONEY = /\b(?:revenue|sales|income|profit|turnover|gmv|aov|billing|collections?|business)\b/i;
const COST = /\b(?:costs?|expenses?|spend|spending|losses|wastage|waste|overheads?|bills?|cac)\b/i;
const COUNT =
  /\b(?:users|customers|clients|followers|subscribers|downloads|traffic|visitors|visits|leads|sign-?ups|registrations|orders|footfall|members|merchants|installs|errors|bugs|defects|complaints|tickets|incidents|returns|calls|escalations|outages|crashes)\b/i;
const FEELING =
  /\b(?:experience|communication|relationships?|morale|culture|understanding|skills?|collaboration|knowledge|awareness|visibility|brand|presence|teamwork|usability|ui|ux|design|look)\b/i;

function changeUp(line: Line): Option[] | null {
  const match = UP.exec(line.body);
  if (!match) return null;
  const start = match.index + match[0].length;
  const end = objectEnd(line.body, start);
  const object = line.body.slice(start, end);
  if (!object.trim() || object.split(/\s+/).length > 9) return null;
  const rest = line.body.slice(end);
  const by = /^\s+by\b/i.test(rest) ? ' ' : ' by ';
  const months = line.tail('months', 'Time taken', ' in ', n('How many months'), {
    of: 'a',
    one: ' month',
    many: ' months',
  });
  if (FEELING.test(object)) {
    return [
      line.tail('reach', 'People', ', for ', n('How many people'), people()),
      line.tail(
        'rating',
        'Rating',
        ', taking ratings from ',
        n('Rating before'),
        ' to ',
        n('Rating after', 'b'),
      ),
      line.tail(
        'fewer',
        'Fewer complaints',
        ', with ',
        n('Percent fewer complaints'),
        '% fewer complaints',
      ),
    ];
  }
  const share = line.at(end, 'share', 'By percent', by, n('Percent'), '%');
  if (MONEY.test(object)) {
    return [
      line.at(
        end,
        'money',
        'Before and after',
        ' from ₹',
        n('Lakh before'),
        ' lakh to ₹',
        n('Lakh after', 'b'),
        ' lakh a month',
      ),
      share,
      months,
    ];
  }
  if (COUNT.test(object)) {
    return [
      line.at(
        end,
        'count',
        'Before and after',
        ' from ',
        n('Number before'),
        ' to ',
        n('Number after', 'b'),
      ),
      share,
      months,
    ];
  }
  if (TIME.test(object)) return [share, months];
  return [
    line.at(
      end,
      'rate',
      'Before and after',
      ' from ',
      n('Percent before'),
      '% to ',
      n('Percent after', 'b'),
      '%',
    ),
    share,
    months,
  ];
}

function changeDown(line: Line): Option[] | null {
  const match = DOWN.exec(line.body);
  if (!match) return null;
  const start = match.index + match[0].length;
  const end = objectEnd(line.body, start);
  const object = line.body.slice(start, end);
  if (!object.trim() || object.split(/\s+/).length > 9) return null;
  const by = /^\s+by\b/i.test(line.body.slice(end)) ? ' ' : ' by ';
  const share = line.at(end, 'share', 'By percent', by, n('Percent'), '%');
  if (TIME.test(object)) {
    const span = (id: string, unit: string) =>
      line.at(
        end,
        id,
        `${unit.charAt(0).toUpperCase()}${unit.slice(1)}`,
        ' from ',
        n(`${unit} before`),
        ' to ',
        n(`${unit} after`, 'b'),
        ` ${unit}`,
      );
    return /\b(?:latency|response|load|query|api|page)\b/i.test(object)
      ? [span('ms', 'milliseconds'), span('seconds', 'seconds'), share]
      : [span('days', 'days'), span('hours', 'hours'), span('minutes', 'minutes'), share];
  }
  if (COST.test(object)) {
    return [
      line.at(end, 'money', 'Rupees saved', by, '₹', n('Lakh a year'), ' lakh a year'),
      share,
      line.at(
        end,
        'before',
        'Before and after',
        ' from ₹',
        n('Lakh before'),
        ' lakh to ₹',
        n('Lakh after', 'b'),
        ' lakh a month',
      ),
    ];
  }
  if (COUNT.test(object)) {
    return [
      line.at(
        end,
        'count',
        'Before and after',
        ' from ',
        n('Number before'),
        ' to ',
        n('Number after', 'b'),
        ' a month',
      ),
      share,
    ];
  }
  return [
    share,
    line.at(
      end,
      'rate',
      'Before and after',
      ' from ',
      n('Percent before'),
      '% to ',
      n('Percent after', 'b'),
      '%',
    ),
    line.tail('hours', 'Hours saved', ', saving ', n('Hours a week'), ' hours a week'),
  ];
}

function team(line: Line): Option[] | null {
  const LED =
    'led|lead|leading|managed|manage|managing|headed|heading|supervised|supervise|supervising|mentored|mentor|mentoring|coached|coaching|guided|guiding|oversaw|overseeing';
  const match = new RegExp(
    `\\b(?:${LED})\\s+((?:a|an|the|my|our|and managed|and mentored)\\s+)?((?:[\\w&/-]+\\s+){0,4}?)(teams?|crew|squad)\\b(?!['’-]|\\s+(?:meetings?|building|communication|leads?|leaders?|outings?|events?|performance|calendar|operations|efforts?|members|activities|schedules?|targets?))(.*)$`,
    'i',
  ).exec(line.body);
  if (match) {
    const between = match[2] ?? '';
    // "Led the launch with the team" and "led work across teams" are about something else.
    if (!/\b(?:with|across|for|of|to|between|by|in|on|and|from|through)\b/i.test(between)) {
      const rest = match[4] as string;
      const end = line.body.length - rest.length;
      const of = /^\s+of\s+(?=[a-z])/i.exec(rest);
      const isMany = /s$/i.test(match[3] as string);
      const size = of
        ? line.at(end + of[0].length, 'size', 'People', n('How many people'), ' ')
        : line.at(end, 'size', 'People', ' of ', n('How many people'), people());
      const months = line.tail('years', 'Time', ' for ', n('How many years'), {
        of: 'a',
        one: ' year',
        many: ' years',
      });
      if (!isMany)
        return [
          size,
          months,
          line.tail(
            'promoted',
            'Promoted',
            ', with ',
            n('How many were promoted'),
            ' of them promoted',
          ),
        ];
      const counted = line.count(LED, 'teams?');
      return [...(counted ? [line.counted(counted, 'teams', 'How many teams')] : []), size, months];
    }
  }
  const persons = line.count(LED, PERSONS);
  if (!persons) return null;
  return [
    line.counted(persons, 'size', 'How many people'),
    line.tail('promoted', 'Promoted', ', ', n('How many were promoted'), ' of them promoted since'),
    line.tail('months', 'Time', ' for ', n('How many months'), {
      of: 'a',
      one: ' month',
      many: ' months',
    }),
  ];
}

function hiring(line: Line): Option[] | null {
  const counted = line.count(
    'hired|recruited|sourced|interviewed|screened',
    `${PERSONS}|candidates|profiles|talent|resumes|applicants|positions|roles`,
  );
  const days = line.tail(
    'days',
    'Days per role',
    ', in about ',
    n('How many days'),
    ' days for each role',
  );
  const roles = line.tail(
    'roles',
    'Roles a year',
    ', filling ',
    n('How many roles'),
    { of: 'a', one: ' role', many: ' roles' },
    ' a year',
  );
  if (counted)
    return [
      line.counted(counted, 'count', 'How many'),
      days,
      line.tail('months', 'Time taken', ' in ', n('How many months'), {
        of: 'a',
        one: ' month',
        many: ' months',
      }),
    ];
  if (
    /^(?:led|ran|managed|handled|headed|drove|owned|did|run|manage|lead|handle)\b.*\b(?:recruitment|hiring|talent acquisition|recruiting)\b/i.test(
      line.body,
    )
  ) {
    return [
      roles,
      days,
      line.tail('teams', 'Teams', ', across ', n('How many teams'), {
        of: 'a',
        one: ' team',
        many: ' teams',
      }),
    ];
  }
  return null;
}

function budget(line: Line): Option[] | null {
  const match =
    /\bbudgets?\b(?!\s+(?:reports?|tracking|planning|sheets?|variance|process|reviews?|for\s+the\s+year\s+ahead))/i.exec(
      line.body,
    );
  if (
    !match ||
    !/\b(?:managed|handled|owned|planned|controlled|ran|allocated|oversaw|manage|managing|prepared|tracked)\b/i.test(
      line.body,
    )
  )
    return null;
  const end = match.index + match[0].length;
  return [
    line.at(end, 'month', '₹ lakh a month', ' of ₹', n('Lakh a month'), ' lakh a month'),
    line.at(end, 'year', '₹ lakh a year', ' of ₹', n('Lakh a year'), ' lakh a year'),
    line.at(end, 'crore', '₹ crore a year', ' of ₹', n('Crore a year'), ' crore a year'),
    line.tail(
      'share',
      'Percent under budget',
      ', finishing ',
      n('Percent under budget'),
      '% under it',
    ),
  ];
}

function targets(line: Line): Option[] | null {
  if (
    !/\b(?:achieved|met|exceeded|hit|surpassed|reached|beat|crossed|achieving|meeting|exceeding)\b.*\b(?:targets?|quotas?)\b/i.test(
      line.body,
    )
  )
    return null;
  return [
    line.tail('share', 'Percent of target', ', reaching ', n('Percent of target'), '% of target'),
    line.tail('money', 'Target size', ', on a target of ₹', n('Lakh a month'), ' lakh a month'),
    line.tail('run', 'Quarters in a row', ', ', n('How many quarters'), ' quarters in a row'),
  ];
}

function deals(line: Line): Option[] | null {
  const counted = line.count(
    'closed|won|signed|acquired|onboarded|generated|converted|added|brought in|managed|managing|handled|handling|served|retained|sold to|activated',
    '(?<!social media )(?:deals|clients|customers|accounts(?! (?:payable|receivable))|leads|partners|partnerships|merchants|vendors|suppliers|enquiries|dealers|distributors|retailers|sellers|contracts|stores|outlets|branches|schools|hospitals|restaurants)',
  );
  if (counted && !/social media/i.test(line.body)) {
    const thing = line.body.slice(counted.at, counted.end);
    const isFlow = /\b(?:leads|enquiries|deals)$/i.test(thing);
    const isMoney =
      /\b(?:deals|clients|accounts|contracts|partners|partnerships|customers|leads|dealers|distributors)$/i.test(
        thing,
      );
    return [
      line.counted(
        counted,
        'count',
        isFlow ? 'How many a month' : 'How many',
        isFlow ? 'a month' : undefined,
      ),
      ...(isMoney
        ? [line.tail('worth', 'Worth', ', worth ₹', n('Lakh a year'), ' lakh a year')]
        : []),
      line.tail('months', 'Time taken', ' in ', n('How many months'), {
        of: 'a',
        one: ' month',
        many: ' months',
      }),
    ];
  }
  if (
    /^(?:drove|drive|led|lead|managed|manage|handled|handle|headed|ran|did|generated)\s+(?:the\s+|all\s+|new\s+|end-to-end\s+)?(?:\w+\s+){0,2}(?:sales|revenue|business)\b(?!\s+(?:reports?|teams?|data|decks?|analysis|processe?s?|calls?|operations?|requirements?|analytics|enablement|training))/i.test(
      line.body,
    )
  ) {
    return [
      line.tail('money', 'Sales a month', ', bringing in ₹', n('Lakh a month'), ' lakh a month'),
      line.tail('share', 'Percent of target', ', reaching ', n('Percent of target'), '% of target'),
      line.tail('places', 'Cities', ', across ', n('How many cities or areas'), {
        of: 'a',
        one: ' city',
        many: ' cities',
      }),
    ];
  }
  return null;
}

function requests(line: Line): Option[] | null {
  const counted = line.count(
    'handled|resolved|answered|managed|attended|attended to|addressed|took|made|processed|closed|cleared|verified|handle|resolve|handling|resolving|dispatched|packed|delivered',
    'queries|calls|tickets|complaints|requests|emails|chats|issues|orders|invoices|claims|loan applications|applications|transactions|refunds|shipments|payments|bills|escalations|parcels|documents|patients|visitors|guests',
  );
  if (!counted) return null;
  const thing = line.body.slice(counted.at, counted.end);
  const isTalk = /\b(?:queries|calls|tickets|complaints|chats|requests|emails|escalations)$/i.test(
    thing,
  );
  const day = line.counted(counted, 'day', 'How many a day', 'a day');
  const month = line.counted(counted, 'month', 'How many a month', 'a month');
  // Things that are rare are counted by the month first.
  const isRare = /\b(?:issues|escalations|claims|applications|refunds|bills)$/i.test(thing);
  return [
    ...(isRare ? [month, day] : [day, month]),
    isTalk
      ? line.tail(
          'first',
          'Solved first time',
          ', solving ',
          n('Percent solved the first time'),
          '% the first time',
        )
      : line.tail('time', 'On time', ', ', n('Percent done on time'), '% of them on time'),
  ];
}

const DID =
  /^(?:managed|handled|ran|processed|led|oversaw|controlled|maintained|prepared|filed|reconciled|completed|conducted|coordinated|supervised|performed|did|manage|handle|run|process|maintain|prepare|looked after|tracked|organi[sz]ed|audited)\b/i;

function daily(line: Line): Option[] | null {
  if (!DID.test(line.body)) return null;
  const is = (pattern: RegExp) => pattern.test(line.body);
  const errors = line.tail(
    'exact',
    'Percent right',
    ', ',
    n('Percent right'),
    '% without an error',
  );
  if (is(/\bpayroll\b/i)) {
    return [
      line.tail(
        'people',
        'Employees',
        is(/\bfor\b/i) ? ', ' : ' for ',
        n('How many employees'),
        { of: 'a', one: ' employee', many: ' employees' },
        is(/\bfor\b/i) ? ' in all' : '',
      ),
      line.tail('time', 'Days it takes', ', closed in ', n('How many days'), ' days each month'),
      errors,
    ];
  }
  if (is(/\b(?:inventory|stock)\b/i)) {
    return [
      line.tail('items', 'Items', ', ', n('How many items'), ' items in all'),
      line.tail('worth', 'Worth', ', worth ₹', n('Lakh'), ' lakh'),
      line.tail(
        'exact',
        'Stock match',
        ', with ',
        n('Percent that matched'),
        '% matching on count',
      ),
    ];
  }
  if (
    is(
      /\b(?:reconciliations?|reconciled|ledgers?|bookkeeping|accounts payable|accounts receivable|journal entries|month-end)\b/i,
    )
  ) {
    return [
      line.tail(
        'count',
        'Entries a month',
        ', ',
        n('How many entries a month'),
        ' entries a month',
      ),
      line.tail(
        'days',
        'Days it takes',
        ', closed within ',
        n('How many days'),
        ' days each month',
      ),
      line.tail('worth', 'Worth', ', worth ₹', n('Crore a year'), ' crore a year'),
    ];
  }
  if (
    is(/\b(?:GST|TDS|tax|statutory|returns filing)\b/) &&
    is(/\b(?:returns?|filings?|compliance)\b/i)
  ) {
    return [
      line.tail(
        'clients',
        'Companies',
        is(/\bfor\b/i) ? ', ' : ' for ',
        n('How many companies'),
        { of: 'a', one: ' company', many: ' companies' },
        is(/\bfor\b/i) ? ' in all' : '',
      ),
      line.tail('time', 'On time', ', ', n('Percent filed on time'), '% on time'),
    ];
  }
  if (is(/\b(?:dispatch|deliveries|logistics|fleet|warehouse|shipping)\b/i)) {
    return [
      line.tail('orders', 'Orders a day', ', ', n('How many orders a day'), ' orders a day'),
      line.tail('time', 'On time', ', ', n('Percent on time'), '% on time'),
      line.tail('places', 'Cities', ', across ', n('How many cities'), {
        of: 'a',
        one: ' city',
        many: ' cities',
      }),
    ];
  }
  const audits = line.count(
    'conducted|completed|performed|led|handled|did',
    'audits|inspections|site visits|stock checks',
  );
  if (audits)
    return [
      line.counted(audits, 'count', 'How many a year', 'a year'),
      line.tail('places', 'Sites', ', across ', n('How many sites'), {
        of: 'a',
        one: ' site',
        many: ' sites',
      }),
    ];
  return null;
}

function training(line: Line): Option[] | null {
  const persons = line.count(
    'trained|taught|coached|onboarded|train|teach|tutored',
    `${PERSONS}|customers|users|shopkeepers|farmers|children`,
  );
  if (persons) {
    return [
      line.counted(persons, 'count', 'How many people'),
      line.tail('months', 'Time taken', ' over ', n('How many months'), {
        of: 'a',
        one: ' month',
        many: ' months',
      }),
      line.tail(
        'faster',
        'Days to be ready',
        ', ready to work alone in ',
        n('How many days'),
        ' days',
      ),
    ];
  }
  const sessions = line.count(
    'conducted|held|ran|organi[sz]ed|delivered|led|gave',
    'sessions?|workshops?|webinars?|trainings?(?! (?:sessions?|programs?|programmes?|workshops?))|classes|training sessions|training programs|training programmes',
  );
  if (!sessions) return null;
  const reach = line.at(sessions.end, 'people', 'People', ' with ', n('How many people'), people());
  return [reach, line.counted(sessions, 'count', 'How many sessions')];
}

function events(line: Line): Option[] | null {
  if (
    !/^(?:organi[sz]ed|hosted|planned|managed|coordinated|conducted|ran|led|headed|anchored)\b.*\b(?:events?|fests?|festival|conferences?|seminars?|webinars?|meetups?|exhibitions?|camps?|hackathons?|tournaments?|placement drive|donation drive|blood donation|trade shows?)\b/i.test(
      line.body,
    )
  )
    return null;
  const counted = line.count(
    'organi[sz]ed|hosted|planned|managed|coordinated|conducted|ran|led',
    'events|seminars|webinars|meetups|exhibitions|camps|conferences|tournaments',
  );
  return [
    line.tail(
      'people',
      'People who came',
      ', with ',
      n('How many people came'),
      people(),
      ' attending',
    ),
    line.tail('budget', 'Budget', ', on a budget of ₹', n('Lakh'), ' lakh'),
    ...(counted
      ? [line.counted(counted, 'count', 'How many events')]
      : [line.tail('team', 'Volunteers', ', with ', n('How many volunteers'), ' volunteers')]),
  ];
}

function campaigns(line: Line): Option[] | null {
  if (
    /\b(?:instagram|facebook|linkedin|youtube|social media)\b.*\b(?:accounts?|pages?|handles?|channels?|presence|profiles?)\b/i.test(
      line.body,
    ) &&
    /^(?:managed|handled|ran|grew|built|led|manage|created)\b/i.test(line.body)
  ) {
    return [
      line.tail(
        'followers',
        'Followers',
        ', growing followers from ',
        n('Followers before'),
        ' to ',
        n('Followers after', 'b'),
      ),
      line.tail(
        'reach',
        'People reached',
        ', reaching ',
        n('People reached a month'),
        ' people a month',
      ),
      line.tail('posts', 'Posts a week', ', with ', n('Posts a week'), ' posts a week'),
    ];
  }
  if (
    /^(?:ran|run|managed|manage|planned|launched|executed|created|led|handled|designed|set up|optimi[sz]ed|running|managing)\b.*\b(?:campaigns?|ads|adverts|promotions)\b/i.test(
      line.body,
    )
  ) {
    const counted = line.count(
      'ran|run|managed|planned|launched|executed|created|led|handled|designed|running|managing',
      'campaigns|ads|promotions',
    );
    return [
      line.tail('leads', 'Leads', ', bringing in ', n('How many leads'), ' leads'),
      line.tail('spend', '₹ spent a month', ', with ₹', n('Lakh a month'), ' lakh spent a month'),
      line.tail('cost', 'Cost of a lead', ', at ₹', n('Rupees a lead'), ' a lead'),
      ...(counted ? [line.counted(counted, 'count', 'How many campaigns')] : []),
    ];
  }
  const pieces = line.count(
    'wrote|write|published|created|edited|produced|shot|designed|made|writing|creating',
    'blogs?(?! posts)|blog posts|articles|social posts|posts|videos|newsletters|case studies|reels|emailers|scripts|creatives|banners|posters|illustrations',
  );
  if (pieces) {
    return [
      line.counted(pieces, 'count', 'How many a month', 'a month'),
      line.tail(
        'reach',
        'People reached',
        ', reaching ',
        n('People reached a month'),
        ' people a month',
      ),
      line.tail('clicks', 'Clicks', ', with ', n('Percent who clicked'), '% clicking through'),
    ];
  }
  if (/^(?:managed|handled|led|ran|did|owned|worked|manage)\b.*\bSEO\b/i.test(line.body)) {
    return [
      line.tail(
        'visits',
        'Visits',
        ', taking visits from ',
        n('Visits a month before'),
        ' to ',
        n('Visits a month after', 'b'),
        ' a month',
      ),
      line.tail(
        'words',
        'Keywords on page one',
        ', with ',
        n('How many keywords'),
        ' keywords on page one',
      ),
    ];
  }
  return null;
}

const MAKING =
  /^(?:re-?)?(?:built|build|developed|develop|created|create|designed|design|made|launched|launch|implemented|implement|shipped|ship|coded|set up|rolled out|introduced|rebuilt|redesigned|revamped|delivered)\b/i;
const TOOL =
  /\b(?:dashboards?|tools?|reports?|trackers?|templates?|scripts?|macros?|sheets?|bots?|chatbots?|sop|process(?:es)?|workflows?|checklists?|system)\b/i;
const FOR_USERS =
  /\b(?:apps?|applications?|features?|modules?|flows?|portals?|platforms?|products?|games?|screens|plugins?|extensions?|checkout)\b/i;
const SITE =
  /\b(?:websites?|web pages?|landing pages?|pages?|sites?|online store|storefront|blog)\b/i;
const SERVICE =
  /\b(?:apis?|services?|microservices|backend|pipelines?|jobs?|integrations?|database|architecture|infrastructure)\b/i;

function making(line: Line, family: Family | null): Option[] | null {
  if (!MAKING.test(line.body)) return null;
  if (
    /^(?:wrote|write|added|created|automated|built|developed|implemented)\b.*\b(?:unit tests?|test cases|test suites?|integration tests?|regression|test scripts)\b/i.test(
      line.body,
    )
  )
    return tests(line);
  const object = line.body.slice(0, objectEnd(line.body, 0));
  // Said in one breath when the thing made ends the sentence, after a comma when more was said.
  const link = object.length === line.body.length ? ' ' : ', ';
  const used = line.tail(
    'people',
    'People using it',
    `${link}used by `,
    n('How many people'),
    people(),
  );
  const saving = line.tail('hours', 'Hours saved', ', saving ', n('Hours a week'), ' hours a week');
  if (SERVICE.test(object)) {
    return [
      line.tail(
        'requests',
        'Requests a day',
        `${link}handling `,
        n('Requests a day'),
        ' requests a day',
      ),
      line.tail('speed', 'Speed', `${link}answering in `, n('Milliseconds'), ' ms'),
      saving,
    ];
  }
  if (TOOL.test(object)) {
    return [
      used,
      saving,
      line.tail(
        'time',
        'Before and after',
        ', cutting the work from ',
        n('Hours before'),
        ' to ',
        n('Hours after', 'b'),
        ' hours',
      ),
    ];
  }
  if (SITE.test(object)) {
    return [
      line.tail('visits', 'Visitors', `${link}with `, n('Visitors a month'), ' visitors a month'),
      line.tail(
        'share',
        'Sign-ups',
        ', with ',
        n('Percent who signed up or bought'),
        '% signing up',
      ),
      line.tail('weeks', 'Time taken', ' in ', n('How many weeks'), {
        of: 'a',
        one: ' week',
        many: ' weeks',
      }),
    ];
  }
  if (FOR_USERS.test(object)) {
    return [
      used,
      line.tail(
        'share',
        'What it moved',
        ', raising ',
        w('what went up', 'sign-ups'),
        ' by ',
        n('Percent'),
        '%',
      ),
      family === 'design'
        ? line.tail('tested', 'Tested with', ', tested with ', n('How many people'), people())
        : line.tail('weeks', 'Time taken', ' in ', n('How many weeks'), {
            of: 'a',
            one: ' week',
            many: ' weeks',
          }),
    ];
  }
  return null;
}

function tests(line: Line): Option[] | null {
  const counted = line.count(
    'wrote|write|created|automated|added|executed|built|developed',
    '(?:unit |integration |regression |automated |manual )*(?:test cases|tests|test scripts)',
  );
  return [
    ...(counted ? [line.counted(counted, 'count', 'How many tests')] : []),
    line.tail('cover', 'Code covered', ', covering ', n('Percent of the code'), '% of the code'),
    line.tail(
      'bugs',
      'Fewer bugs',
      ', with ',
      n('Percent fewer bugs'),
      '% fewer bugs after release',
    ),
  ];
}

function moving(line: Line): Option[] | null {
  if (
    /^(?:migrated|ported)\b|^(?:moved|upgraded)\b.*\b(?:database|servers?|services?|systems?|app|application|platform|website|code|codebase|cloud|AWS|Azure|GCP)\b/i.test(
      line.body,
    )
  ) {
    return [
      line.tail(
        'services',
        'How much moved',
        ', ',
        n('How many'),
        ' ',
        w('services, records or users', 'services'),
        ' in all',
      ),
      line.tail('down', 'Downtime', ', with ', n('Minutes of downtime'), ' minutes of downtime'),
      line.tail('cost', 'Cheaper to run', ', cutting the running cost by ', n('Percent'), '%'),
    ];
  }
  if (
    !/\btests?\b/i.test(line.body) &&
    /^(?:streamlined|optimi[sz]ed|automated|simplified|moderni[sz]ed|digiti[sz]ed|standardi[sz]ed)\b/i.test(
      line.body,
    )
  ) {
    if (
      /\b(?:quer(?:y|ies)|apis?|page|app|application|website|database|code|backend|load|images?)\b/i.test(
        line.body,
      )
    ) {
      return [
        line.tail(
          'speed',
          'Before and after',
          ', taking response time from ',
          n('Milliseconds before'),
          ' to ',
          n('Milliseconds after', 'b'),
          ' ms',
        ),
        line.tail('share', 'Percent faster', ', making it ', n('Percent faster'), '% faster'),
        line.tail('cost', 'Cheaper to run', ', cutting the running cost by ', n('Percent'), '%'),
      ];
    }
    return [
      line.tail('hours', 'Hours saved', ', saving ', n('Hours a week'), ' hours a week'),
      line.tail(
        'days',
        'Days',
        ', cutting the time from ',
        n('Days before'),
        ' to ',
        n('Days after', 'b'),
        ' days',
      ),
      line.tail('people', 'People using it', ', now used by ', n('How many people'), people()),
    ];
  }
  const isTests =
    /^(?:wrote|write|executed|automated)\b.*\b(?:unit tests?|integration tests?|test cases|test scripts|regression tests?)\b/i;
  return isTests.test(line.body) ? tests(line) : null;
}

function reports(line: Line): Option[] | null {
  if (
    !/^(?:prepared|created|generated|made|produced|compiled|submitted|prepare|presented)\b.*\b(?:reports?|MIS|presentations?|decks?|financial statements?|dashboards?)\b/i.test(
      line.body,
    )
  )
    return null;
  return [
    line.tail(
      'teams',
      'Teams or branches',
      ', covering ',
      n('How many teams or branches'),
      ' ',
      w('teams, branches or stores', 'branches'),
    ),
    line.tail('people', 'People using them', ', used by ', n('How many people'), people()),
    line.tail('hours', 'Hours saved', ', saving ', n('Hours a month'), ' hours a month'),
  ];
}

function research(line: Line): Option[] | null {
  const counted = line.count(
    'conducted|ran|did|carried out|led|held',
    '(?:user |customer |market |field |in-depth |usability )*(?:interviews|surveys|tests|studies|focus groups|calls)',
  );
  if (
    !counted &&
    !/^(?:conducted|ran|did|carried out|led)\s+(?:\w+\s+){0,2}(?:user|customer|market|usability)\s+(?:research|testing|survey)\b/i.test(
      line.body,
    )
  )
    return null;
  return [
    line.tail('people', 'People', ', speaking to ', n('How many people'), people()),
    ...(counted ? [line.counted(counted, 'count', 'How many')] : []),
    line.tail(
      'changes',
      'What changed',
      ', leading to ',
      n('How many changes'),
      { of: 'a', one: ' change', many: ' changes' },
      ' in the product',
    ),
  ];
}

function awards(line: Line): Option[] | null {
  if (
    !/\b(?:won|winner|secured|ranked|awarded|received|finalist|runner-?up|topped)\b.*\b(?:contest|hackathon|competition|olympiad|quiz|awards?|prize|challenge|scholarship|employee of the|performer|exam)\b/i.test(
      line.body,
    )
  )
    return null;
  return [
    line.tail('teams', 'Teams', ', out of ', n('How many teams'), ' teams'),
    line.tail('people', 'People', ', out of ', n('How many people'), people()),
  ];
}

const TOPICS: { title: string; read: (line: Line, family: Family | null) => Option[] | null }[] = [
  { title: 'How many took part?', read: awards },
  { title: 'Better by how much?', read: changeUp },
  { title: 'Down by how much?', read: changeDown },
  { title: 'How many people?', read: team },
  { title: 'How many did you hire?', read: hiring },
  { title: 'How big was the budget?', read: budget },
  { title: 'What was the target?', read: targets },
  { title: 'How many people did you train?', read: training },
  { title: 'How many, and worth how much?', read: deals },
  { title: 'How many did you handle?', read: requests },
  { title: 'How big was it?', read: events },
  { title: 'How much did you do?', read: daily },
  { title: 'What came out of it?', read: campaigns },
  { title: 'What did it change?', read: moving },
  { title: 'Who uses it, or what does it save?', read: making },
  { title: 'How big was this?', read: reports },
  { title: 'How many people did you ask?', read: research },
];

/** "Various projects": the number goes where the vague word is. */
function vagueCount(line: Line): Missing | null {
  const match =
    /\b(?:various|several|multiple|many|numerous|a number of|lots of)\s+((?:[a-z-]+\s+)?(projects|clients|customers|vendors|teams|reports|campaigns|events|stores|branches|products|features|sites|workshops|sessions|stakeholders|websites|apps|audits|suppliers|dealers))\b/i.exec(
      line.body,
    );
  if (!match) return null;
  const things = (match[2] as string).toLowerCase();
  const label = `How many ${things}`;
  const option = (id: string, name: string, before: string): Option => ({
    id,
    label: name,
    parts: tidy([
      line.body.slice(0, match.index) + before,
      n(label),
      ` ${match[1]}`,
      line.body.slice(match.index + match[0].length) + line.dot,
    ]),
  });
  return {
    title: `${label}?`,
    options: [
      option('count', 'The number', ''),
      // For the one who is sure of a part of them only.
      option('over', 'More than', 'more than '),
    ],
  };
}

/** What number would make this line stronger, or null when it needs none or we cannot tell. */
export function missingNumber(text: string, family: Family | null): Missing | null {
  if (hasFigure(text)) return null;
  // Read past a weak opening, so that "Responsible for managing a team" is still about a team.
  const line = new Line(text);
  if (line.body.split(/\s+/).length < 2 || line.body.length > 260) return null;
  // What came of it is said already: "..., which ended late fees".
  if (/,\s+(?:which|so that|so)\s+\w/i.test(line.body)) return null;
  const vague = vagueCount(line);
  if (vague) return vague;
  for (const { title, read } of TOPICS) {
    const options = read(line, family);
    if (options?.length) return { title, options: options.slice(0, 4) };
  }
  return null;
}

/** "Grew sign-ups 20%": of what, and over how long? Only for a line that says nothing more. */
export function missingBase(text: string): Missing | null {
  const line = new Line(text);
  if (
    line.body.split(/\s+/).length > 8 ||
    /\b(?:from|in|over|within|per|a|year|month|quarter|target)\b/i.test(line.body)
  )
    return null;
  const match =
    /^(?:grew|increased|improved|raised|reduced|cut|boosted|lowered|decreased)\b.*?(?:\s+by)?\s+\d+(?:\.\d+)?\s?%$/i.exec(
      line.body,
    );
  if (!match) return null;
  return {
    title: 'From what, to what?',
    options: [
      line.tail(
        'base',
        'Before and after',
        ', from ',
        n('Number before'),
        ' to ',
        n('Number after', 'b'),
      ),
      line.tail('months', 'Time taken', ' in ', n('How many months'), {
        of: 'a',
        one: ' month',
        many: ' months',
      }),
    ],
  };
}

/** Ways to make a line concrete when there is no number to give. */
export function withoutNumber(text: string): Option[] {
  const line = new Line(text);
  const has = (pattern: RegExp) => pattern.test(line.body);
  const all: (Option | null)[] = [
    has(/\bfor\b/i)
      ? null
      : line.tail('whom', 'Say who it was for', ' for ', w('who it was for', 'the finance team')),
    line.tail(
      'changed',
      'Say what changed',
      ', so that ',
      w('what was better after', 'orders stopped going missing'),
    ),
    has(/\b(?:using|with|through|via|by|in|on)\b/i)
      ? null
      : line.tail('tool', 'Name the tool or way', ' using ', w('the tool or way', 'Excel')),
    has(/\b(?:daily|weekly|monthly|quarterly|yearly|every|each|regular(?:ly)?)\b/i)
      ? null
      : line.tail('often', 'Say how often', ' every ', w('day, week or month', 'week')),
  ];
  return all.filter((option) => option !== null).slice(0, 3);
}

/** A line of its own for a job that has none. */
export function firstLines(family: Family | null): Option[] {
  const make = (id: string, label: string, ...parts: Part[]): Option => ({ id, label, parts });
  const what = (label: string, hint: string, id: string) => w(label, hint, id);
  const made = make(
    'made',
    'Something you made',
    'Built ',
    what('what you made', 'a stock tracker', 'x'),
    ' for ',
    what('who used it', 'the store team', 'y'),
  );
  const ran = make(
    'ran',
    'Something you ran',
    'Ran ',
    what('what you ran', 'the night shift', 'x'),
    ' for ',
    what('who or where', 'the Pune centre', 'y'),
  );
  const sold = make(
    'sold',
    'Something you sold',
    'Sold ',
    what('what you sold', 'home loans', 'x'),
    ' to ',
    what('who bought it', 'salaried customers', 'y'),
    ', worth ₹',
    n('Lakh a month', 'a'),
    ' lakh a month',
  );
  const fixed = make(
    'fixed',
    'Something you made better',
    'Improved ',
    what('what got better', 'delivery time', 'x'),
    ' by ',
    what('how you did it', 'planning routes a day ahead', 'y'),
  );
  switch (family) {
    case 'sales':
      return [sold, ran, fixed];
    case 'operations':
    case 'finance':
    case 'people':
      return [ran, fixed, made];
    default:
      return [made, fixed, ran];
  }
}
