import { signOffFor } from '@/modules/email-rules';
import { checkedUnits, type PitchContext } from '../context';
import {
  assertWorthSending,
  composeDirect,
  composeDocs,
  fallbackTitle,
  greetingFor,
  PitchFailure,
  withProgramLines,
  withSources,
  type Docs,
} from '../pipeline';
import type { NewRecipient } from '../queries';
import { buildTailoredResume } from '../resume';
import { DOC_KINDS, type SizeTier } from '../schema';
import { removeSentences } from '../text';
import type { CheckedClaim, OwnPage, UnitRef } from '../types';
import { checkByRule, type OwnCheck } from './check';
import type { OwnDraft, OwnProblem } from './shape';

/** A draft by the candidate's own AI, laid out and checked. Pure: no database, no AI call. */

export interface Judged {
  docs: Docs;
  claims: CheckedClaim[];
  unchecked: UnitRef[];
  ownPages: OwnPage[];
  /** Anything here: nothing is saved. */
  problems: OwnProblem[];
  /** What was left out by itself and does not stand in the way. */
  notes: string[];
}

export interface Setting {
  context: PitchContext;
  tier: SizeTier | null;
  recipients: NewRecipient[];
  rules: string[];
  now: Date;
  /** Take out what is refused, and go on with the rest. */
  leaveOut: boolean;
}

/** Taking a sentence out can leave another without its meaning: looked at again, a few times. */
const MAX_ROUNDS = 4;

const TOO_LITTLE: OwnProblem = {
  where: 'Shape',
  sentence: null,
  reason:
    'Too little is left of the email or the case study. Every part of the case study needs its content.',
  nearest: null,
};

const DROPPED: [RegExp, string][] = [
  [/^headline/, 'The resume keeps its own headline: the new one is not a title from the profile.'],
  [/^summary/, 'The resume keeps its own summary: the new one has a figure the profile does not.'],
  [
    /^experience/,
    'One job in the resume was left out: its id is not in the profile, or came twice.',
  ],
  [/^highlight/, 'A resume line was left out: it has a figure that this job does not have.'],
  [/^skill/, 'A skill was left out of the resume: it is not in the profile.'],
];
const notesOf = (dropped: string[]): string[] =>
  DROPPED.filter(([kind]) => dropped.some((item) => kind.test(item))).map(([, text]) => text);

function check(docs: Docs, draft: OwnDraft, context: PitchContext, ours: Set<string>): OwnCheck {
  const units = DOC_KINDS.flatMap((doc) => checkedUnits(doc, docs[doc], context.profile)).filter(
    (unit) => !ours.has(unit.text),
  );
  const titles = new Set([docs.email.title ?? '', docs.case_study.title ?? '']);
  return checkByRule(units, titles, draft.evidence, draft.companyFacts, context);
}

export function judge(draft: OwnDraft, setting: Setting): Judged {
  const { context, now } = setting;
  let docs = composeDirect(
    composeDocs(
      draft,
      context,
      greetingFor(setting.tier, setting.recipients, context.role.isDirect),
      signOffFor(context.profile.fullName, setting.rules),
    ),
    draft,
    context,
    now,
  );
  const ours = new Set<string>();
  let result = check(docs, draft, context, ours);
  for (let round = 0; setting.leaveOut && result.refused.length > 0 && round < MAX_ROUNDS;) {
    round += 1;
    const next = { ...docs };
    for (const kind of DOC_KINDS) {
      const remove = result.refused
        .filter(({ unit }) => unit.doc === kind)
        .map(({ unit }) => unit.text);
      if (remove.length === 0) continue;
      let { title } = docs[kind];
      if (title !== null && remove.includes(title)) {
        title = fallbackTitle(kind, context.role);
        ours.add(title);
      }
      next[kind] = { title, body: removeSentences(kind, docs[kind].body, remove) };
    }
    docs = next;
    result = check(docs, draft, context, ours);
  }

  const problems = result.refused.map(({ problem }) => problem);
  try {
    assertWorthSending(docs, context);
  } catch (error) {
    if (!(error instanceof PitchFailure)) throw error;
    problems.push(TOO_LITTLE);
  }
  const settled = withProgramLines(withSources(docs, result.claims) as Docs, context.role);
  return {
    docs: settled,
    claims: result.claims,
    unchecked: result.unchecked,
    ownPages: draft.companyFacts
      .filter((page) => result.fromOwnPages.has(page.id))
      .map(({ id, url, title, quote }) => ({
        url,
        title,
        quote,
        sentences: result.fromOwnPages.get(id) ?? [],
      })),
    problems,
    notes: notesOf(buildTailoredResume(draft.resume, context.profile).dropped),
  };
}
