import {
  KNOWS_THE_WAY,
  PATH_FINISHED,
  PATH_HIDDEN,
  TEAM_SKIPPED,
  type CandidateFacts,
  type Facts,
  type GuidePath,
  type HiringFacts,
  type PathStep,
  type StepState,
} from './types';

/**
 * The way from a new account to the first win, as steps. A step is ticked by a record in the
 * database and by nothing else, so a press on a button never counts as having done it.
 */

const step = (id: string, label: string, state: StepState): PathStep => ({ id, label, state });
const done = (isDone: boolean, otherwise: StepState): StepState => (isDone ? 'done' : otherwise);

function candidateSteps(facts: CandidateFacts): PathStep[] {
  const isSetUp = facts.hasProfile && facts.hasPreferences;
  const isSent = facts.sent > 0;
  const ready: StepState = isSetUp ? 'ready' : 'locked';
  return [
    step('resume', 'Your resume', done(facts.hasProfile, 'ready')),
    step(
      'wants',
      'What you want',
      done(facts.hasPreferences, facts.hasProfile ? 'ready' : 'locked'),
    ),
    // A pitch that was sent and is not in the list any more was still picked.
    step('pick', 'Pick a job', done(facts.hasPitch || isSent, ready)),
    step('send', 'Send a pitch', done(isSent, facts.hasPitch && isSetUp ? 'ready' : 'locked')),
    step('look', 'Resume style', done(facts.hasResume, ready)),
    step('goal', 'Weekly goal', done(facts.hasGoal, ready)),
  ];
}

function hiringSteps(facts: HiringFacts, marks: ReadonlySet<string>): PathStep[] {
  const { isVerified, hasRole } = facts;
  const hasApplicant = facts.applicants > 0;
  const team = marks.has(TEAM_SKIPPED) ? 'skipped' : isVerified ? 'ready' : 'locked';
  return [
    step('email', 'Work email', done(isVerified, 'ready')),
    step('role', 'First role', done(isVerified && hasRole, isVerified ? 'ready' : 'locked')),
    step(
      'applicant',
      'First applicant',
      done(isVerified && hasApplicant, isVerified && hasRole ? 'waiting' : 'locked'),
    ),
    step(
      'answer',
      'First answer',
      done(isVerified && facts.answered > 0, isVerified && hasApplicant ? 'ready' : 'locked'),
    ),
    step('team', 'Your team', done(isVerified && facts.teammates > 0, team)),
  ];
}

export function pathFor(facts: Facts, marks: ReadonlySet<string> = new Set()): GuidePath {
  const steps = facts.kind === 'candidate' ? candidateSteps(facts) : hiringSteps(facts, marks);
  const first = (state: StepState) => steps.find((item) => item.state === state);
  return {
    kind: facts.kind,
    steps,
    // What they can do comes before what they wait for.
    openId: (first('ready') ?? first('waiting') ?? null)?.id ?? null,
    done: steps.filter((item) => item.state === 'done').length,
  };
}

/** Nothing left for them to do or to wait for. */
export const isFinished = (path: GuidePath): boolean => path.openId === null;

/** Before these are done there is nothing else on Home, so the path cannot be put away. */
export const isSetUp = (facts: Facts): boolean =>
  facts.kind === 'candidate' ? facts.hasProfile && facts.hasPreferences : facts.isVerified;

const knowsTheWay = (facts: Facts): boolean =>
  (facts.kind === 'candidate' ? facts.sent : facts.answered) >= KNOWS_THE_WAY;

/**
 * Whether Home shows the path. It ends for good with the last step, whatever is undone later,
 * and somebody who has plainly found their way never sees it.
 */
export function isPathShown(facts: Facts, marks: ReadonlySet<string>): boolean {
  if (!isSetUp(facts)) return true;
  if (marks.has(PATH_FINISHED) || marks.has(PATH_HIDDEN)) return false;
  return !knowsTheWay(facts);
}
