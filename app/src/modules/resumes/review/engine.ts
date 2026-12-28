import { buildResume, jobKeys, shortHash } from '../build';
import { estimatePages } from '../estimate';
import { figureStrength, hasFigure } from '../figures';
import { safeLink, type ResumeSettings, type ResumeSource } from '../types';
import { familyOf, linkWanted } from './family';
import { longestGap } from './gap';
import { firstLines, missingBase, missingNumber, withoutNumber } from './measures';
import { firstPerson, openingOf, otherVerbs, passive, weakOpening, wrongTense } from './openings';
import { isListed, isSame, unlistedSkills } from './skills';
import {
  DEFAULT_REVIEW,
  type CheckId,
  type Edit,
  type ExtraList,
  type Family,
  type Finding,
  type Group,
  type Option,
  type Part,
  type Place,
  type Review,
  type ReviewSettings,
} from './types';
import { openingVerb, type Tense } from './verbs';
import {
  capitals,
  declaration,
  fitsAnyone,
  inTwo,
  isLong,
  isOnlyClaims,
  isSoftSkill,
  isVagueHeadline,
  looksLikeNickname,
  personal,
  plainWords,
  slips,
  type Taken,
} from './words';

/**
 * Reads a resume the way a careful recruiter would and says what to improve, by plain rules
 * anyone can check. No AI: the same resume always gets the same answer, at once and for free.
 *
 * A wrong finding costs more trust than a missed one, so every rule here is narrow, and a line
 * it does not understand is left alone. Pure, and safe to import from client components.
 */

export interface ReviewInput {
  source: ResumeSource;
  settings: ResumeSettings;
  /** The title of the job aimed at, and what its posting asks for. */
  job?: { title: string; asks: string[] } | null;
  today: Date;
}

/** Parts a person types on the Resume screen, where that screen has them. */
interface Extras {
  projects?: { title?: string; points?: string[] }[];
  achievements?: string[];
  certificates?: string[];
}
const extrasOf = (settings: ResumeSettings): Extras | null =>
  (settings as ResumeSettings & { extras?: Extras | null }).extras ?? null;
const reviewOf = (settings: ResumeSettings): ReviewSettings =>
  (settings as { review?: ReviewSettings }).review ?? DEFAULT_REVIEW;

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const listed = (names: string[]) =>
  names.length <= 2
    ? names.join(' and ')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

type Job = ResumeSource['experience'][number];
interface Line {
  job: number;
  line: number;
  key: string;
  /** As it is stored, and as it is shown. */
  raw: string;
  text: string;
  where: string;
  tense: Tense;
  isOver: boolean;
}
interface Seen {
  at: number;
  key: string;
  job: Job;
  lines: Line[];
}

const GROUP_OF: Record<CheckId, Group> = {
  'no-number': 'results',
  'no-base': 'results',
  'no-target': 'results',
  'weak-opening': 'wording',
  passive: 'wording',
  'first-person': 'wording',
  tense: 'wording',
  'same-opening': 'wording',
  'line-long': 'wording',
  'line-short': 'wording',
  'empty-claim': 'wording',
  capitals: 'wording',
  slip: 'wording',
  'full-stops': 'wording',
  duplicate: 'wording',
  personal: 'layout',
  declaration: 'layout',
  contact: 'missing',
  'email-name': 'layout',
  link: 'missing',
  'summary-missing': 'missing',
  'summary-long': 'layout',
  'summary-generic': 'wording',
  'headline-missing': 'missing',
  'headline-vague': 'wording',
  'skills-few': 'missing',
  'skills-many': 'layout',
  'skills-unlisted': 'missing',
  'skills-soft': 'layout',
  'job-empty': 'missing',
  'job-thin': 'missing',
  'job-many': 'layout',
  'dates-missing': 'missing',
  'dates-wrong': 'layout',
  'dates-uneven': 'layout',
  gap: 'missing',
  'no-projects': 'missing',
  'too-long': 'layout',
  letters: 'layout',
};

/** Letters the fonts in the PDF do not hold: Latin, Greek, Cyrillic and Devanagari are there. */
const NOT_IN_PDF =
  /[^\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Devanagari}\p{Script=Common}\p{Script=Inherited}]/u;

const MAX_LINES = 8;
const SUMMARY_WORDS = 90;

/** All lines of one job as they are to be, with some replaced (or taken off, by null). */
export function linesEdit(
  key: string,
  highlights: string[],
  changes: Record<number, string | null>,
): Edit {
  return {
    kind: 'lines',
    job: key,
    from: highlights,
    to: highlights.flatMap((text, was) => {
      const next = changes[was];
      if (next === null) return [];
      return [{ was, text: next ?? text }];
    }),
  };
}

export function reviewResume({ source, settings, job: aim, today }: ReviewInput): Review {
  const chosen = reviewOf(settings);
  const setAside = new Set(chosen.setAside);
  const extras = extrasOf(settings);
  const keys = jobKeys(source.experience);
  const hiddenJobs = new Set(settings.hiddenJobs);
  const hiddenLines = new Set(settings.hiddenLines);
  const shows = settings.sections;

  const jobs: Seen[] = source.experience
    .map((job, at) => {
      const own = keys[at] as (typeof keys)[number];
      const isOver = !job.isCurrent && job.endYear !== null;
      const lines = job.highlights
        .map((raw, line) => ({
          job: at,
          line,
          key: own.lines[line] as string,
          raw,
          text: oneLine(raw),
          where: `${oneLine(job.title)}, ${oneLine(job.company)}`,
          tense: 'past' as Tense,
          isOver,
        }))
        .filter((line) => line.text !== '' && !hiddenLines.has(line.key));
      // A job still held may be told either way. New words follow the way most of its lines go.
      const forms = lines.map((line) => openingVerb(line.text)?.form);
      const past = forms.filter((form) => form === 'past').length;
      const now = forms.filter((form) => form === 'base' || form === 's').length;
      const tense: Tense = isOver || past > now ? 'past' : 'now';
      return { at, key: own.key, job, lines: lines.map((line) => ({ ...line, tense })) };
    })
    .filter((item) => shows.experience && !hiddenJobs.has(item.key));
  const lines = jobs.flatMap((item) => item.lines);

  // A break is on the resume as a job, and is not one: it needs no lines and names no trade.
  const worked = jobs.filter((item) => !/\b(?:career break|sabbatical)\b/i.test(item.job.title));
  const latest = worked.find((item) => item.job.isCurrent) ?? worked[0];
  const family: Family | null =
    chosen.target?.kind === 'family'
      ? chosen.target.family
      : ((aim ? familyOf(aim.title) : null) ??
        (latest ? familyOf(latest.job.title) : null) ??
        familyOf(source.headline ?? '') ??
        (source.experience.length === 0 ? 'first' : null));

  const found: Finding[] = [];
  const add = (
    check: CheckId,
    key: string,
    weight: number,
    place: Place,
    where: string,
    title: string,
    why: string,
    more: Partial<Finding> = {},
  ) => {
    found.push({
      id: `${check}/${key}`,
      check,
      group: GROUP_OF[check],
      weight,
      title,
      why,
      place,
      where,
      options: [],
      canEdit: null,
      ...more,
    });
  };

  // --- line by line -------------------------------------------------------------------

  /** The rules that read one line by itself. True when a number was asked for. */
  const readLine = (
    text: string,
    raw: string,
    key: string,
    place: Place,
    where: string,
    tense: Tense,
    isOver: boolean,
    less: number,
    takeOff: Edit,
    isSentence: boolean,
  ): { base: string } | null => {
    const line = (
      check: CheckId,
      weight: number,
      title: string,
      why: string,
      options: Option[],
      mark?: [number, number],
      more: Partial<Finding> = {},
    ) =>
      add(check, key, weight - less, place, where, title, why, {
        quote: text,
        mark,
        options,
        canEdit: 600,
        ...more,
      });
    const remove = (label: string): Option => ({ id: 'remove', label, edits: [takeOff] });
    const without = (taken: Taken): Option[] => [
      ...(taken.rest
        ? [{ id: 'rest', label: 'Keep the rest of the line', parts: [taken.rest] }]
        : []),
      remove('Take the line off'),
    ];

    const secret = personal(text);
    if (secret) {
      line(
        'personal',
        96,
        `${secret.what} should not be here`,
        'It plays no part in hiring, and a resume travels far. Leave it out.',
        without(secret),
        secret.mark,
      );
      return null;
    }
    const formal = declaration(text);
    if (formal) {
      line(
        'declaration',
        58,
        'This line is not needed any more',
        'Declarations and references are asked for later, so the space is better used for your work.',
        without(formal),
        formal.mark,
      );
      return null;
    }
    const shouted = capitals(text);
    if (shouted) {
      line(
        'capitals',
        60,
        'Write this in small letters',
        'A line in capitals is slower to read.',
        shouted.options,
      );
      return null;
    }
    if (isOnlyClaims(text)) {
      line(
        'empty-claim',
        62,
        'Show this instead of saying it',
        'Anyone can write these words. One thing you did proves them.',
        [
          remove('Take the line off'),
          ...firstLines(family).map((option) => ({ ...option, id: `write-${option.id}` })),
        ],
      );
      return null;
    }
    const slip = slips(text, isSentence);
    if (slip) {
      line(
        'slip',
        72,
        'A small slip to fix',
        'Slips like this are easy to miss and easy for a reader to notice.',
        slip.options,
        slip.mark,
      );
      // The other rules would read the slip as part of the line.
      return null;
    }
    if (!isSentence) return null;

    const weak = weakOpening(text, tense);
    const first = weak ? null : firstPerson(text, tense);
    const turned = weak || first ? null : passive(text, tense);
    const old = weak || first || turned || !isOver ? null : wrongTense(text);
    const opening = weak ?? first ?? turned ?? old;
    if (weak) {
      line(
        'weak-opening',
        76,
        `Swap “${text.slice(...weak.mark)}” for what you did`,
        'The first word is the one that gets read. Make it the thing you did.',
        weak.options,
        weak.mark,
      );
    } else if (first) {
      line(
        'first-person',
        66,
        `Leave out “${text.slice(...first.mark)}”`,
        'A resume is about you already, so the line can start with the work.',
        first.options,
        first.mark,
      );
    } else if (turned) {
      line(
        'passive',
        64,
        'Say that you did it',
        'As it stands, a reader cannot tell who did the work.',
        turned.options,
        turned.mark,
      );
    } else if (old) {
      line(
        'tense',
        70,
        'This job is over, so say it in the past',
        'Mixed tenses make a reader stop and check the dates.',
        old.options,
        old.mark,
      );
    }
    if (isLong(text)) {
      const halves = inTwo(text);
      line(
        'line-long',
        56,
        'Shorten this line',
        'Past two lines on the page, most readers skip to the next one.',
        halves
          ? [{ id: 'two', label: 'Make it two lines', parts: [halves[0]], then: halves[1] }]
          : [],
      );
    }
    const sure = opening?.options[0];
    const said =
      sure && !sure.note && sure.parts?.every((part) => typeof part === 'string')
        ? sure.parts.join('')
        : text;
    return { base: said };
  };

  const askNumber = (
    text: string,
    base: string,
    key: string,
    place: Place,
    where: string,
    less: number,
  ): boolean => {
    const missing = missingNumber(base, family) ?? missingNumber(text, family);
    if (!missing) return false;
    const isChange = /^(?:Better|Down)/.test(missing.title);
    add(
      'no-number',
      key,
      (isChange ? 90 : 82) - less,
      place,
      where,
      missing.title,
      'A number is what a reader remembers. An honest estimate is fine.',
      { quote: text, options: missing.options, withoutNumber: withoutNumber(base), canEdit: 600 },
    );
    return true;
  };

  jobs.forEach((item, order) => {
    const less = Math.min(order * 6, 18);
    const said = new Map<Line, string>();
    for (const line of item.lines) {
      const read = readLine(
        line.text,
        line.raw,
        line.key,
        { kind: 'line', job: line.job, line: line.line, key: line.key },
        line.where,
        line.tense,
        line.isOver,
        less,
        linesEdit(item.key, item.job.highlights, { [line.line]: null }),
        true,
      );
      if (read) said.set(line, read.base);
    }
    // Numbers are asked for until half the lines of a job have one: more would read as a sum.
    // "Improved" by how much and "led a team" of how many are always asked.
    const able = [...said].filter(([line]) => !hasFigure(line.text));
    const changes = able.filter(([, base]) =>
      /^\W*(?:(?:improved|increased|reduced|grew|boosted|cut|decreased)\b|(?:led|managed|headed|mentored)\s+(?:\S+\s+){1,4}teams?\b)/i.test(
        base,
      ),
    );
    const left = able.filter((entry) => !changes.includes(entry));
    let wanted =
      Math.ceil(item.lines.length / 2) -
      item.lines.filter((line) => hasFigure(line.text) || setAside.has(`no-number/${line.key}`))
        .length;
    for (const [line, base] of [...changes, ...left]) {
      const isLeft = setAside.has(`no-number/${line.key}`);
      if (!isLeft && wanted <= 0 && !changes.some(([one]) => one === line)) continue;
      const place: Place = { kind: 'line', job: line.job, line: line.line, key: line.key };
      if (askNumber(line.text, base, line.key, place, line.where, less) && !isLeft) wanted -= 1;
    }
    for (const line of item.lines) {
      const place: Place = { kind: 'line', job: line.job, line: line.line, key: line.key };
      const base = missingBase(line.text);
      if (base) {
        add(
          'no-base',
          line.key,
          68 - less,
          place,
          line.where,
          base.title,
          'A percentage says more when a reader knows where it began.',
          { quote: line.text, options: base.options, canEdit: 600 },
        );
      }
      const has = found.some((finding) => finding.id.endsWith(`/${line.key}`));
      if (!has && line.text.split(' ').length <= 3 && !hasFigure(line.text)) {
        add(
          'line-short',
          line.key,
          46 - less,
          place,
          line.where,
          'Say a little more',
          'So few words leave a reader guessing what you did.',
          { quote: line.text, options: withoutNumber(line.text), canEdit: 600 },
        );
      }
    }
  });

  if (extras) {
    const each = (list: ExtraList, at: number, all: string[], where: string, isSentence: boolean) =>
      all.forEach((raw, line) => {
        const text = oneLine(raw);
        if (!text) return;
        const key = `x:${shortHash(`${list}${at}${text.toLowerCase()}`)}`;
        const place: Place = { kind: 'extra', list, at, line, key };
        const takeOff: Edit = {
          kind: 'extra',
          list,
          at,
          from: all,
          to: all.filter((_, index) => index !== line),
        };
        const read = readLine(text, raw, key, place, where, 'past', false, 8, takeOff, isSentence);
        const isAnyNumber = all.some((other) => hasFigure(other));
        if (read && list === 'project' && line === 0 && !isAnyNumber) {
          askNumber(text, read.base, key, place, where, 12);
        }
      });
    extras.projects?.forEach((project, at) =>
      each('project', at, project.points ?? [], oneLine(project.title ?? '') || 'Project', true),
    );
    each('achievements', 0, extras.achievements ?? [], 'Achievements', true);
    each('certificates', 0, extras.certificates ?? [], 'Certificates', false);
  }

  // --- lines held against each other -----------------------------------------------------

  const words = new Map<string, Line>();
  for (const line of lines) {
    const plain = plainWords(line.text);
    const before = words.get(plain);
    if (!before) {
      words.set(plain, line);
      continue;
    }
    const own = jobs.find((item) => item.at === line.job) as Seen;
    add(
      'duplicate',
      line.key,
      74,
      { kind: 'line', job: line.job, line: line.line, key: line.key },
      line.where,
      'You have said this already',
      before.job === line.job
        ? 'The same line is higher up in this job.'
        : `The same line is under ${oneLine((source.experience[before.job] as Job).company)}.`,
      {
        quote: line.text,
        options: [
          {
            id: 'remove',
            label: 'Take this one off',
            edits: [linesEdit(own.key, own.job.highlights, { [line.line]: null })],
          },
        ],
        canEdit: 600,
      },
    );
  }

  const used = new Map<string, Line[]>();
  for (const line of lines) {
    const verb = openingOf(line.text);
    if (verb) used.set(verb, [...(used.get(verb) ?? []), line]);
  }
  const verbs = new Set(used.keys());
  for (const [, same] of used) {
    const perJob = new Map<number, number>();
    same.forEach((line, index) => {
      const nth = (perJob.get(line.job) ?? 0) + 1;
      perJob.set(line.job, nth);
      if (nth < 3 && index < 3) return;
      const options = otherVerbs(line.text, verbs);
      const word = line.text.split(' ')[0] as string;
      if (options.length === 0) return;
      add(
        'same-opening',
        line.key,
        42 - index,
        { kind: 'line', job: line.job, line: line.line, key: line.key },
        line.where,
        `“${word}” opens ${same.length} of your lines`,
        'A different verb here keeps a reader’s eye moving.',
        { quote: line.text, mark: [0, word.length], options, canEdit: 600 },
      );
    });
  }

  const stops = lines.filter((line) => /[a-z\d%)]\.$/i.test(line.text));
  const fewer = Math.min(stops.length, lines.length - stops.length);
  if (lines.length >= 4 && fewer >= 2) {
    const isDropping = stops.length * 2 <= lines.length;
    const edits = jobs.flatMap((item) => {
      const changes: Record<number, string> = {};
      for (const line of item.lines) {
        const hasStop = line.text.endsWith('.');
        if (isDropping && stops.includes(line)) changes[line.line] = line.text.slice(0, -1);
        else if (!isDropping && !hasStop && /[\p{L}\d%)]$/u.test(line.text)) {
          changes[line.line] = `${line.text}.`;
        }
      }
      return Object.keys(changes).length > 0
        ? [linesEdit(item.key, item.job.highlights, changes)]
        : [];
    });
    add(
      'full-stops',
      'all',
      30,
      { kind: 'page' },
      'All your lines',
      'End every line the same way',
      `${stops.length} of your ${lines.length} lines end with a full stop and the others do not.`,
      {
        options: [
          {
            id: isDropping ? 'none' : 'all',
            label: isDropping ? 'No full stops' : 'Full stops on every line',
            edits,
          },
        ],
      },
    );
  }

  // --- the top of the page ----------------------------------------------------------------

  const { contact } = settings;
  const links = contact.links.map(safeLink).filter((link) => link !== null);
  const hasEmail = contact.email !== '';
  const hasPhone = contact.phone.trim() !== '';
  const top = 'Top of your resume';
  if (!hasEmail || !hasPhone) {
    const fields: ('email' | 'phone')[] = [
      ...(hasEmail ? [] : (['email'] as const)),
      ...(hasPhone ? [] : (['phone'] as const)),
    ];
    add(
      'contact',
      fields.join('.'),
      fields.length === 2 ? 100 : 71,
      { kind: 'contact' },
      top,
      fields.length === 2
        ? 'Add your email and phone'
        : `Add your ${fields[0]}${fields[0] === 'phone' ? ' number' : ' address'}`,
      fields.length === 2
        ? 'Nobody can reach you from this resume yet.'
        : hasEmail
          ? 'Many recruiters call before they write.'
          : 'Interview invites and offers come by email.',
      { tool: { kind: 'contact', fields } },
    );
  }
  if (hasEmail && looksLikeNickname(contact.email)) {
    add(
      'email-name',
      shortHash(contact.email.toLowerCase()),
      65,
      { kind: 'contact' },
      top,
      'Use an email with your name in it',
      'It is one of the first things a reader sees.',
      { quote: contact.email, tool: { kind: 'contact', fields: ['email'] } },
    );
  }
  const wanted = linkWanted(family);
  const hosts = links.map((link) => new URL(link).hostname.replace(/^www\./, ''));
  if (!hosts.some(wanted.isIt) && links.length < 3) {
    add(
      'link',
      family ?? 'any',
      wanted.weight,
      { kind: 'contact' },
      top,
      wanted.title,
      wanted.why,
      {
        tool: { kind: 'contact', fields: ['link'], linkLabel: wanted.label },
      },
    );
  }

  const role = oneLine(latest?.job.title ?? '');
  const company = oneLine(latest?.job.company ?? '');
  const study = source.education[0];
  const degree = study
    ? oneLine([study.degree, study.fieldOfStudy].filter(Boolean).join(' in ') || study.institution)
    : '';
  const best = source.skills
    .map(oneLine)
    .filter((name) => name && !isSoftSkill(name))
    .slice(0, 3);
  const blank = (id: string, label: string, hint: string): Part => ({
    id,
    label,
    kind: 'words',
    hint,
  });

  const headlines: Option[] = role
    ? [
        {
          id: 'field',
          label: 'What you work on',
          parts: [`${role}, `, blank('w', 'what you work on', 'payments and checkout')],
        },
        ...(best.length >= 2
          ? [
              {
                id: 'skills',
                label: 'Your best skills',
                parts: [`${role}, ${listed(best.slice(0, 2))}`],
              },
            ]
          : []),
        ...(company && latest?.job.isCurrent
          ? [{ id: 'company', label: 'Where you work', parts: [`${role} at ${company}`] }]
          : []),
      ]
    : [
        ...(degree
          ? [
              {
                id: 'study',
                label: 'What you studied',
                parts: [
                  `${degree}, looking for a first job in `,
                  blank('w', 'the kind of work', 'data analysis'),
                ],
              },
            ]
          : []),
        {
          id: 'aim',
          label: 'What you want to do',
          parts: [
            blank('w', 'the job you want', 'Junior analyst'),
            ' who knows ',
            best.length >= 2 ? listed(best.slice(0, 2)) : blank('x', 'your best skill', 'Excel'),
          ],
        },
      ];
  const headline = oneLine(source.headline ?? '');
  const headlinePlace: Place = { kind: 'headline' };
  if (!headline) {
    add(
      'headline-missing',
      'none',
      78,
      headlinePlace,
      top,
      'Add a line under your name',
      'It tells a reader in one glance what you do.',
      { options: headlines, canEdit: 200 },
    );
  } else {
    const secret = personal(headline);
    const key = shortHash(headline.toLowerCase());
    if (secret) {
      add(
        'personal',
        key,
        96,
        headlinePlace,
        top,
        `${secret.what} should not be here`,
        'It plays no part in hiring, and a resume travels far. Leave it out.',
        {
          quote: headline,
          mark: secret.mark,
          options: secret.rest
            ? [{ id: 'rest', label: 'Keep the rest', parts: [secret.rest] }]
            : headlines,
          canEdit: 200,
        },
      );
    } else if (isVagueHeadline(headline)) {
      add(
        'headline-vague',
        key,
        73,
        headlinePlace,
        top,
        'Say what you do under your name',
        'These words fit almost anyone, and they are read first.',
        { quote: headline, options: headlines, canEdit: 200 },
      );
    } else {
      const slip = slips(headline, false);
      if (slip) {
        add(
          'slip',
          key,
          72,
          headlinePlace,
          top,
          'A small slip to fix',
          'It is right under your name, where everyone looks.',
          {
            quote: headline,
            mark: slip.mark,
            options: slip.options,
            canEdit: 200,
          },
        );
      }
    }
  }

  // --- the summary --------------------------------------------------------------------------

  const good = best.length > 0 ? ` Good at ${listed(best)}.` : '';
  const summaries: Option[] = role
    ? [
        {
          id: 'work',
          label: 'What you do and for whom',
          parts: [
            `${role}${company && latest?.job.isCurrent ? ` at ${company}` : ''}, working on `,
            blank('w', 'what you work on', 'checkout and refunds'),
            ' for ',
            blank('x', 'who it is for', 'small shops'),
            `.${good}`,
          ],
        },
        {
          id: 'proud',
          label: 'Lead with your best result',
          parts: [
            `${role} who `,
            blank('w', 'the result you are proudest of', 'halved refund complaints'),
            `.${good} Looking for `,
            blank('x', 'the work you want next', 'a team building for small towns'),
            '.',
          ],
        },
      ]
    : [
        {
          id: 'first',
          label: 'What you studied and made',
          parts: [
            `${degree || 'Graduate'}.${good} Built `,
            blank('w', 'something you made', 'a bus timing app'),
            ' and want to work in ',
            blank('x', 'the kind of work', 'software testing'),
            '.',
          ],
        },
      ];
  const summary = (source.summary ?? '').trim();
  const flat = oneLine(summary);
  const summaryPlace: Place = { kind: 'summary' };
  if (shows.summary) {
    const key = shortHash(flat.toLowerCase());
    const secret = flat ? personal(flat) : null;
    const formal = flat ? declaration(flat) : null;
    const anyone = flat ? fitsAnyone(flat) : null;
    const slip = flat ? slips(flat, false) : null;
    if (!flat) {
      add(
        'summary-missing',
        'none',
        68,
        summaryPlace,
        'Summary',
        'Add a two line summary',
        'It is the first thing read, and it decides whether the rest is.',
        { options: summaries, canEdit: 2000 },
      );
    } else if (secret || formal) {
      const taken = (secret ?? formal) as Taken;
      add(
        secret ? 'personal' : 'declaration',
        key,
        secret ? 96 : 58,
        summaryPlace,
        'Summary',
        secret ? `${taken.what} should not be here` : 'A declaration is not needed any more',
        secret
          ? 'It plays no part in hiring, and a resume travels far. Leave it out.'
          : 'It is asked for later, if at all.',
        {
          quote: flat,
          mark: taken.mark,
          options: taken.rest
            ? [{ id: 'rest', label: 'Keep the rest', parts: [taken.rest] }]
            : summaries,
          canEdit: 2000,
        },
      );
    } else if (anyone) {
      add(
        'summary-generic',
        key,
        75,
        summaryPlace,
        'Summary',
        'Make the summary about you',
        'These words are on many resumes. Say what you do and what you are good at.',
        { quote: flat, mark: anyone, options: summaries, canEdit: 2000 },
      );
    } else if (flat.split(' ').length > SUMMARY_WORDS) {
      const sentences = flat.match(/[^.!?]+[.!?]+(?=\s|$)/g) ?? [];
      const cuts = [3, 2]
        .map((count) => ({ count, text: sentences.slice(0, count).join('').trim() }))
        .filter(({ count, text }) => {
          const n = text.split(' ').length;
          return sentences.length > count && n >= 15 && n <= SUMMARY_WORDS * 0.75;
        });
      add(
        'summary-long',
        key,
        57,
        summaryPlace,
        'Summary',
        'Cut the summary to a few lines',
        `It runs to ${flat.split(' ').length} words. About fifty get read.`,
        {
          quote: flat,
          options: cuts.map(({ count, text }) => ({
            id: `first-${count}`,
            label: `Keep the first ${count === 2 ? 'two' : 'three'} sentences`,
            parts: [text],
          })),
          canEdit: 2000,
        },
      );
    } else if (slip) {
      add(
        'slip',
        key,
        72,
        summaryPlace,
        'Summary',
        'A small slip to fix',
        'Slips like this are easy to miss and easy for a reader to notice.',
        {
          quote: flat,
          mark: slip.mark,
          options: slip.options,
          canEdit: 2000,
        },
      );
    }
  }

  // --- skills -----------------------------------------------------------------------------------

  if (shows.skills) {
    const skills = source.skills;
    const place: Place = { kind: 'skills' };
    const unlisted = unlistedSkills(
      lines.map((line) => line.text),
      skills,
    ).map((item) => ({ ...item }));
    const asks = aim?.asks ?? [];
    unlisted.sort(
      (a, b) =>
        Number(asks.some((ask) => isSame(ask, b.name))) -
        Number(asks.some((ask) => isSame(ask, a.name))),
    );
    const soft = skills.filter(isSoftSkill);
    if (skills.length < 3) {
      add(
        'skills-few',
        skills.length === 0 ? 'none' : shortHash(skills.join('|').toLowerCase()),
        74,
        place,
        'Skills',
        skills.length === 0 ? 'List your skills' : 'Add a few more skills',
        'Recruiters search by skill, so one that is not written here is not found.',
        { tool: { kind: 'skills', add: unlisted.slice(0, 8), take: [] } },
      );
    } else if (unlisted.length > 0) {
      const some = unlisted.slice(0, 8);
      add(
        'skills-unlisted',
        shortHash(
          some
            .map((item) => item.name)
            .join('|')
            .toLowerCase(),
        ),
        asks.length > 0 ? 69 : 50,
        place,
        'Skills',
        some.length === 1
          ? `Add ${some[0]?.name} to your skills`
          : `Add ${plural(some.length, 'skill', 'skills')} your lines already show`,
        'Your lines name them, and recruiters search the skills list.',
        { tool: { kind: 'skills', add: some, take: [] } },
      );
    }
    if (soft.length > 0 && skills.length - soft.length >= 3) {
      const kept = skills.filter((name) => !soft.includes(name));
      add(
        'skills-soft',
        shortHash(soft.join('|').toLowerCase()),
        48,
        place,
        'Skills',
        `Take ${listed(soft.slice(0, 3))} off your skills`,
        'Nobody searches for these. Your lines can show them better.',
        {
          options: [
            {
              id: 'take',
              label: soft.length === 1 ? 'Take it off' : `Take ${soft.length} off`,
              edits: [{ kind: 'skills', from: skills, to: kept }],
            },
          ],
        },
      );
    }
    if (skills.length > 30) {
      const text = lines.map((line) => line.text).join('\n');
      const idle = skills.filter(
        (name) => !isListed(name, [text]) && !asks.some((ask) => isSame(ask, name)),
      );
      add(
        'skills-many',
        shortHash(skills.join('|').toLowerCase()),
        49,
        place,
        'Skills',
        'Trim your skills to the ones that matter',
        `There are ${skills.length} here. In a long list the best ones get lost.`,
        { tool: { kind: 'skills', add: [], take: idle.length >= 5 ? idle : skills } },
      );
    }
  }

  // --- jobs and dates -----------------------------------------------------------------------------

  const jobPlace = (item: Seen): Place => ({ kind: 'job', job: item.at, key: item.key });
  const jobName = (item: Seen) => `${oneLine(item.job.title)}, ${oneLine(item.job.company)}`;
  const nowMonth = today.getFullYear() * 12 + today.getMonth();
  const monthsAt = (job: Job) => {
    if (job.startYear === null) return 0;
    const start = job.startYear * 12 + (job.startMonth ?? 12) - 1;
    const end =
      job.endYear !== null && !job.isCurrent
        ? job.endYear * 12 + (job.endMonth ?? 1) - 1
        : nowMonth;
    return end - start;
  };
  worked.slice(0, 4).forEach((item, order) => {
    const older = worked.slice(1).some((other) => other.lines.length >= item.lines.length + 2);
    if (item.lines.length === 0 && order < 3) {
      add(
        'job-empty',
        item.key,
        order === 0 ? 88 : 54,
        jobPlace(item),
        jobName(item),
        `Say what you did at ${oneLine(item.job.company)}`,
        'A title alone does not show a reader what you can do.',
        { options: firstLines(family), tool: { kind: 'write', job: item.at }, canEdit: 600 },
      );
    } else if (
      order === 0 &&
      item.lines.length <= 2 &&
      (older || (item.lines.length === 1 && monthsAt(item.job) >= 12))
    ) {
      add(
        'job-thin',
        item.key,
        61,
        jobPlace(item),
        jobName(item),
        'Give your latest job more lines',
        older
          ? 'It is read most closely, and an older job has more to say.'
          : 'It is read most closely, and one line sells it short.',
        { options: firstLines(family), tool: { kind: 'write', job: item.at }, canEdit: 600 },
      );
    }
  });
  const byStrength = (list: Line[]) =>
    [...list].sort(
      (a, b) => figureStrength(a.text) - figureStrength(b.text) || b.job - a.job || b.line - a.line,
    );
  const toHide = (list: Line[]) =>
    byStrength(list).map((line) => ({
      key: line.key,
      text: line.text,
      from: oneLine((source.experience[line.job] as Job).company),
    }));
  for (const item of jobs) {
    if (item.lines.length <= MAX_LINES) continue;
    add(
      'job-many',
      item.key,
      50,
      jobPlace(item),
      jobName(item),
      `Keep the best of these ${item.lines.length} lines`,
      'Four to six strong lines are read. The rest hide them.',
      { tool: { kind: 'hide', lines: toHide(item.lines) } },
    );
  }

  for (const item of jobs) {
    const { job } = item;
    const start = job.startYear === null ? null : job.startYear * 12 + (job.startMonth ?? 1) - 1;
    const end =
      job.endYear === null || job.isCurrent ? null : job.endYear * 12 + (job.endMonth ?? 12) - 1;
    const dates = (check: CheckId, weight: number, title: string, why: string) =>
      add(
        check,
        `${item.key}.${shortHash(`${job.startYear}.${job.startMonth}.${job.endYear}.${job.endMonth}`)}`,
        weight,
        jobPlace(item),
        jobName(item),
        title,
        why,
        {
          tool: { kind: 'dates', job: item.at },
        },
      );
    if (start !== null && ((end !== null && end < start) || start > nowMonth)) {
      dates(
        'dates-wrong',
        92,
        'Check the dates of this job',
        start > nowMonth ? 'It starts in the future.' : 'It ends before it starts.',
      );
    } else if (start === null || (job.endYear === null && !job.isCurrent)) {
      dates(
        'dates-missing',
        80,
        start === null ? 'Add the dates of this job' : 'Add when this job ended',
        'Recruiters look for this first, and guess when it is not there.',
      );
    }
  }
  const dated = jobs.filter((item) => item.job.startYear !== null);
  const isShort = ({ job }: Seen) =>
    job.startMonth === null || (!job.isCurrent && job.endYear !== null && job.endMonth === null);
  const uneven = dated.filter(isShort);
  if (dated.length >= 2 && uneven.length > 0 && uneven.length * 2 <= dated.length) {
    const [item] = uneven as [Seen];
    add(
      'dates-uneven',
      item.key,
      28,
      jobPlace(item),
      jobName(item),
      'Add the month here too',
      'Your other jobs show the month, so a year alone looks like something is left out.',
      { tool: { kind: 'dates', job: item.at } },
    );
  }

  const gap = longestGap(
    jobs.map((item) => item.job),
    today,
  );
  if (gap) {
    const at = gap.before
      ? source.experience.findIndex((job) => job.company === gap.before) + 1
      : 0;
    add(
      'gap',
      shortHash(`${gap.after}|${gap.before}|${gap.start.year}.${gap.start.month}`),
      gap.months >= 12 ? 47 : 37,
      { kind: 'gap' },
      gap.before
        ? `Between ${oneLine(gap.after)} and ${oneLine(gap.before)}`
        : `Since ${oneLine(gap.after)}`,
      `Say what you did in these ${gap.months} months`,
      'Breaks are normal. A line about it answers the question before it is asked.',
      { tool: { kind: 'gap', start: gap.start, end: gap.end, at } },
    );
  }

  const starts = dated.map(({ job }) => (job.startYear as number) * 12 + (job.startMonth ?? 1) - 1);
  const years = starts.length > 0 ? (nowMonth - Math.min(...starts)) / 12 : 0;

  if (extras && !extras.projects?.some((project) => project.title || project.points?.length)) {
    const isNew = family === 'first' || years < 2;
    if (isNew || (family === 'tech' && years < 5)) {
      add(
        'no-projects',
        'none',
        isNew ? 77 : 43,
        { kind: 'page' },
        'Projects',
        'Add a project',
        isNew
          ? 'Early on, something you made says more than anything else here.'
          : 'Something you built yourself shows what a job title cannot.',
        { tool: { kind: 'go', href: '/resume#projects', label: 'Add a project' } },
      );
    }
  }

  if (family === 'sales' && latest && lines.length >= 2) {
    if (!lines.some((line) => /\b(?:targets?|quotas?)\b/i.test(line.text))) {
      add(
        'no-target',
        latest.key,
        79,
        jobPlace(latest),
        jobName(latest),
        'How did you do against your target?',
        'It is the first thing a sales manager looks for.',
        {
          options: [
            {
              id: 'share',
              label: 'Percent of target',
              parts: [
                'Met ',
                { id: 'a', label: 'Percent of target', kind: 'number' },
                '% of target in ',
                blank('w', 'which year or quarter', 'the last financial year'),
              ],
            },
            {
              id: 'money',
              label: 'Size of the target',
              parts: [
                'Sold ₹',
                { id: 'a', label: 'Lakh sold', kind: 'number' },
                ' lakh against a target of ₹',
                { id: 'b', label: 'Lakh of target', kind: 'number' },
                ' lakh',
              ],
            },
            {
              id: 'rank',
              label: 'Where you ranked',
              parts: [
                'Ranked ',
                { id: 'a', label: 'Your place', kind: 'number' },
                ' of ',
                { id: 'b', label: 'How many in the team', kind: 'number' },
                ' in the sales team',
              ],
            },
          ],
          tool: { kind: 'write', job: latest.at },
          canEdit: 600,
        },
      );
    }
  }

  // --- length ----------------------------------------------------------------------------------------

  const pages = estimatePages(buildResume(source, settings), settings.format);
  const most = years < 3 ? 1 : 2;
  if (pages > most) {
    const fits =
      settings.format !== 'compact' &&
      estimatePages(buildResume(source, settings, 'compact'), 'compact') <= most;
    add(
      'too-long',
      `${most}.${pages}`,
      67,
      { kind: 'page' },
      'The whole page',
      `Bring it down to ${most === 1 ? 'one page' : 'two pages'}`,
      `It fills about ${pages} pages. ${most === 1 ? 'With under three years of work, one is enough.' : 'Few readers get to the third.'}`,
      {
        options: fits
          ? [
              {
                id: 'compact',
                label: 'Use the Compact design',
                edits: [{ kind: 'format', to: 'compact' }],
              },
            ]
          : [],
        tool: { kind: 'hide', lines: toHide(lines).slice(0, 20) },
      },
    );
  }
  if (NOT_IN_PDF.test(JSON.stringify(source))) {
    add(
      'letters',
      'some',
      36,
      { kind: 'page' },
      'The PDF',
      'Some letters may be missing in the PDF',
      'It can show English and Hindi letters. Use the Word file for other scripts.',
      { tool: { kind: 'go', href: '/resume#download', label: 'See downloads' } },
    );
  }

  // --- the answer --------------------------------------------------------------------------------------

  const unique = found.filter(
    (item, index) => found.findIndex((other) => other.id === item.id) === index,
  );
  unique.sort((a, b) => b.weight - a.weight);
  const open = unique.filter((item) => !setAside.has(item.id));
  const lineKeys = new Set(
    open.flatMap((item) => (item.place.kind === 'line' ? [item.place.key] : [])),
  );
  const parts = new Set(open.map((item) => item.place.kind));
  const fine = [
    ...lines.map((line) => !lineKeys.has(line.key)),
    ...(headline ? [!parts.has('headline')] : []),
    ...(flat && shows.summary ? [!parts.has('summary')] : []),
    ...(source.skills.length > 0 && shows.skills ? [!parts.has('skills')] : []),
    ...(hasEmail || hasPhone ? [!parts.has('contact')] : []),
    ...(jobs.length > 0 ? [!open.some((item) => item.check.startsWith('dates'))] : []),
  ].filter(Boolean).length;

  return {
    open,
    aside: unique.filter((item) => setAside.has(item.id)),
    good: fine,
    strengths: strengthsOf(),
    family,
  };

  function strengthsOf(): string[] {
    const list: string[] = [];
    const figures = lines.filter((line) => hasFigure(line.text)).length;
    if (lines.length >= 3 && figures * 2 >= lines.length) {
      list.push(
        figures === lines.length
          ? 'Every line has a number in it.'
          : `${figures} of your ${lines.length} lines have a number in them.`,
      );
    }
    const verbFirst = lines.filter((line) => {
      const verb = openingVerb(line.text);
      return verb && verb.form !== 'ing';
    }).length;
    const isWeak = open.some((item) =>
      ['weak-opening', 'passive', 'first-person'].includes(item.check),
    );
    if (lines.length >= 3 && verbFirst === lines.length && !isWeak) {
      list.push('Every line opens with something you did.');
    }
    if (pages <= most) list.push(pages === 1 ? 'It fits on one page.' : 'It fits on two pages.');
    if (
      jobs.length >= 2 &&
      !open.some((item) => item.check.startsWith('dates') || item.check === 'gap')
    ) {
      list.push('Your dates are complete, with no gap to explain.');
    }
    return list.slice(0, 3);
  }
}
