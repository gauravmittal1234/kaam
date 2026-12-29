import { rangeOf } from './measure';
import type { AnswerStatus, AskedKind, Note, PracticeKind, PracticeSession } from './types';

/** What the stage in the browser needs of a session. Never what was said. */
export interface Turn {
  id: number;
  position: number;
  isFollowUp: boolean;
  question: string;
  kind: AskedKind;
  notes: Note[];
  status: AnswerStatus;
  range: { from: number; to: number };
}
export interface StageView {
  id: number;
  kind: PracticeKind;
  isVoice: boolean;
  isOpen: boolean;
  /** How many main questions. */
  of: number;
  turns: Turn[];
}

export const stageOf = (session: PracticeSession): StageView => ({
  id: session.id,
  kind: session.kind,
  isVoice: session.isVoice,
  isOpen: session.status === 'open',
  of: session.answers.filter((answer) => !answer.isFollowUp).length,
  turns: session.answers.map((answer) => ({
    id: answer.id,
    position: answer.position,
    isFollowUp: answer.isFollowUp,
    question: answer.question,
    kind: answer.kind,
    notes: answer.notes,
    status: answer.status,
    range: rangeOf(answer),
  })),
});

/** The one to answer now. Null: all of them were answered or skipped. */
export const currentTurn = (view: Pick<StageView, 'turns'>): Turn | null =>
  view.turns.find((turn) => turn.status === 'waiting') ?? null;
