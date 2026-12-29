import { describe, expect, it } from 'vitest';
import { CRITERIA_LIBRARY, spreadOf, spreadText } from './scorecard-rules';
import {
  QUESTION_LIBRARY,
  questionProblem,
  refusedBecause,
  type QuestionInput,
} from './question-rules';

const REFUSED: [string, string][] = [
  ['age', 'What is your age?'],
  ['age', 'How old are you?'],
  ['age', 'Please share your date of birth'],
  ['age', 'Are you under 30 years old?'],
  ['age', 'Which year did you graduate? When did you pass 12th?'],
  ['caste', 'What is your caste?'],
  ['caste', 'Do you belong to SC/ST or OBC?'],
  ['caste', 'Which community do you belong to?'],
  ['religion', 'What is your religion?'],
  ['religion', 'Are you a Hindu?'],
  ['marriage', 'What is your marital status?'],
  ['marriage', 'Are you married?'],
  ['marriage', 'Do you have kids?'],
  ['marriage', 'What does your husband do?'],
  ['pregnancy', 'Are you pregnant or planning to be?'],
  ['pregnancy', 'Will you need maternity leave this year?'],
  ['health', 'Do you have any medical conditions?'],
  ['health', 'Do you have a disability?'],
  ['health', 'How is your health?'],
  ['gender', 'What is your gender?'],
  ['gender', 'Are you a woman?'],
  ['come from', 'What is your native place?'],
  ['come from', 'What is your mother tongue?'],
  ['politics', 'Which political party do you support?'],
  ['earn', 'What is your current CTC?'],
  ['earn', 'Please attach your last salary slips'],
  ['papers', 'Share your Aadhaar number'],
  ['papers', 'Can you pay a refundable deposit?'],
];
const ALLOWED = [
  'Have you worked in health care?',
  'Have you built products for married couples planning a wedding?'.replace('married ', ''),
  'Have you led a team of more than five people?',
  'How many years have you worked with payments?',
  'Have you managed a language or localisation team?',
  'What stage of company do you like to work in?',
  'Which package manager do you use?',
  'Can you work from our Pune office three days a week?',
  'Have you improved the average order value of a store?',
  'Do you enjoy working with an active open source community?',
  'What pay do you expect for this role?',
  'How do you manage a disagreement with an engineer?',
];
const asked = (change: Partial<QuestionInput>): QuestionInput => ({
  kind: 'text',
  prompt: 'What have you shipped?',
  options: [],
  isRequired: true,
  ...change,
});

describe('questions a team may not ask', () => {
  it.each(REFUSED)('refuses %s: %s', (about, prompt) => {
    expect(refusedBecause(prompt)).toContain(about);
    expect(questionProblem(asked({ prompt }))).toMatch(/^You cannot ask about /);
  });
  it.each(ALLOWED)('lets a team ask: %s', (prompt) => {
    expect(refusedBecause(prompt)).toBeNull();
  });
  it('is not fooled by the choices, by spacing or by hidden characters', () => {
    const about = asked({ kind: 'choice', prompt: 'Which describes you?' });
    expect(questionProblem({ ...about, options: ['Married', 'Single'] })).toMatch(/marriage/);
    expect(refusedBecause('What is your re\u200bligion?')).toContain('religion');
    expect(refusedBecause('What  is\nyour   *caste*?')).toContain('caste');
  });
  it('has nothing refused in its own library, and says what else is wrong', () => {
    for (const question of QUESTION_LIBRARY) expect(questionProblem(question)).toBeNull();
    for (const { name, hint } of CRITERIA_LIBRARY) {
      expect(refusedBecause(name) ?? refusedBecause(hint)).toBeNull();
    }
    expect(questionProblem(asked({ prompt: 'Why?' }))).toMatch(/in full/);
    expect(questionProblem(asked({ kind: 'choice', options: ['One', ' '] }))).toMatch(
      /two choices/,
    );
    expect(questionProblem(asked({ kind: 'choice', options: ['One', 'one'] }))).toMatch(/the same/);
  });
});

describe('what the scores say together', () => {
  const criteria = [
    { id: 1, name: 'Craft' },
    { id: 2, name: 'Clear writing' },
    { id: 3, name: 'Follow through' },
  ];
  const card = (...scores: (number | null)[]) => ({
    scores: scores.map((score, index) => ({ criterionId: index + 1, score })),
  });
  it('shows the spread and where they differ, with no total', () => {
    const lines = spreadOf(criteria, [card(4, 3, null), card(1, 3, null), card(3, 4, 2)]);
    expect(lines.map((line) => line.view)).toEqual(['apart', 'close', 'alone']);
    expect(lines[0]?.counts).toEqual([1, 0, 1, 1]);
    expect(Object.keys(lines[0] ?? {})).toEqual(['criterionId', 'name', 'counts', 'given', 'view']);
    expect(spreadText(lines)).toBe('You see it differently on Craft. Talk about that first.');
  });
  it('does not call one opinion agreement', () => {
    expect(spreadText(spreadOf(criteria, [card(3, 3, 3)]))).toMatch(/^One person has scored/);
    expect(spreadText(spreadOf(criteria, [card(3, 3, 3), card(4, 3, 2)]))).toBe(
      'You are close on everything.',
    );
  });
});
