import type { OwnStages } from '@/modules/hiring';
import type { SentApplication } from '@/modules/outreach';
import { STEPS, type Counts, type Step } from './targets';

/** Which steps an application has reached, from what happened and not only where it stands. */

export interface Reached {
  pitchId: number;
  roleTitle: string;
  companyName: string;
  /** The day it went, in India, YYYY-MM-DD. */
  day: string;
  steps: Step[];
}

export interface ReachedFacts {
  sent: SentApplication[];
  hiring: OwnStages[];
  /** The application each interview or offer belongs to. Null: none on Rolish. */
  interviews: { pitchId: number | null; status: string }[];
  offers: { pitchId: number | null }[];
}

type Line = 'sent' | 'replied' | 'interview' | 'offer';
const LINE: Line[] = ['sent', 'replied', 'interview', 'offer'];

/**
 * The steps in a history of stages. An ending (not a fit, closed, withdrawn) keeps what
 * came before it. A step back on the line is a correction: what lay beyond it is dropped.
 */
function walked(stages: string[]): Set<Line> {
  let steps: Line[] = [];
  for (const stage of stages) {
    const at = LINE.findIndex((line) => line === stage);
    if (at < 0) continue;
    steps = [...steps.filter((step) => LINE.indexOf(step) < at), LINE[at] as Line];
  }
  return new Set(steps);
}

/** The hiring team's stages in the words of the line. The rest are endings. */
const TEAM_STAGE: Record<string, Line> = { shortlisted: 'sent', hired: 'offer' };

export function reachedSteps(facts: ReachedFacts): Reached[] {
  const hiring = new Map(facts.hiring.map((item) => [item.pitchId, item]));
  const interviewed = new Set(
    facts.interviews.filter((item) => item.status !== 'cancelled').map((item) => item.pitchId),
  );
  const offered = new Set(facts.offers.map((item) => item.pitchId));
  return facts.sent.map((item) => {
    const team = hiring.get(item.pitchId);
    const own = walked(item.stages);
    const theirs = walked((team?.stages ?? []).map((stage) => TEAM_STAGE[stage] ?? stage));
    const hasOffer = offered.has(item.pitchId) || own.has('offer') || theirs.has('offer');
    const hasInterview =
      hasOffer || interviewed.has(item.pitchId) || own.has('interview') || theirs.has('interview');
    // Never worked out from a later step: an interview typed in is not a reply that came.
    const hasReply = item.hasReply || own.has('replied') || Boolean(team?.hasActed);
    const steps: Step[] = ['applied'];
    if (hasReply) steps.push('replied');
    if (hasInterview) steps.push('interview');
    if (hasOffer) steps.push('offer');
    return {
      pitchId: item.pitchId,
      roleTitle: item.roleTitle,
      companyName: item.companyName,
      day: item.day,
      steps,
    };
  });
}

export const countSteps = (list: Reached[]): Counts =>
  Object.fromEntries(
    STEPS.map((step) => [step, list.filter((item) => item.steps.includes(step)).length]),
  ) as Counts;
