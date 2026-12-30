import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDb } from '@/lib/db';
import { startPitch } from '@/modules/pitch';
import { PRODUCT_STUDY } from '@/test/studies';
import { EVIDENCE, S, setUpPitchWorld } from '@/test/pitch';
import { loadContext, type PitchContext } from '../context';
import { loadPitchById } from '../queries';
import type { UnitRef } from '../types';
import { checkByRule } from './check';
import { readPasted } from './read';
import { readShape } from './shape';

/** The check by rule, sentence by sentence, and the forgiving reader of a paste. */

let context: PitchContext;
beforeAll(async () => {
  const world = await setUpPitchWorld();
  const { pitchId } = await startPitch(world.asha, world.roleId, { writer: 'own_ai' });
  context = (await loadContext((await loadPitchById(pitchId))!))!;
});
afterAll(closeDb);

const verdict = (
  text: string,
  quote?: string,
  over: Partial<UnitRef> & { sourceId?: string } = {},
): 'backed' | 'refused' | 'not checked' | 'plain' => {
  const { sourceId = 'profile', ...unit } = over;
  const result = checkByRule(
    [{ doc: 'email', text, ...unit }],
    new Set(),
    quote ? [{ sentence: text, sourceId, quote }] : [],
    [],
    context,
  );
  if (result.refused.length > 0) return 'refused';
  if (result.claims.length > 0) return 'backed';
  return result.unchecked.length > 0 ? 'not checked' : 'plain';
};

const DROP = 'Cut checkout drop-off from 31% to 22% in two quarters.';
const PRICING = 'Ran the pricing test that moved annual plans from 18% to 27% of new sign-ups.';

describe('the check by rule', () => {
  it.each([
    [S.result, DROP],
    [S.before, PRICING],
    [S.who, EVIDENCE[S.who]],
    // The program finds the line by itself when the sentence plainly says it.
    [S.result, undefined],
  ])('backs: %s', (text, quote) => expect(verdict(text, quote)).toBe('backed'));

  it.each([
    ['a figure the line does not have', 'I cut checkout drop-off from 31% to 12%.', DROP],
    ['another employer', 'At Paperboat Systems I cut checkout drop-off from 31% to 22%.', DROP],
    ['a stronger word', 'I led the team that cut checkout drop-off from 31% to 22%.', DROP],
    ['a line about something else', 'I built a design team in Mumbai from scratch.', DROP],
    ['a quote nobody wrote', 'I speak four languages.', 'Speaks four languages fluently'],
    ['the opposite', 'I never cut checkout drop-off from 31% to 22%.', DROP],
    ['an award', 'I won an award for payments.', undefined],
    ['a link', 'See my work at https://evil.example/asha.', undefined],
    [
      'a claim about the candidate from the job post',
      'I own the checkout that small businesses use to take payments.',
      'Own the checkout that small businesses use to take payments.',
    ],
  ])('refuses %s', (_, text, quote) =>
    expect(verdict(text, quote, quote?.startsWith('Own') ? { sourceId: 'job_post' } : {})).toBe(
      'refused',
    ),
  );

  it('leaves a question and a proposal alone', () => {
    expect(verdict('Could we speak for 20 minutes next week?')).toBe('plain');
    expect(verdict('I would start by measuring where merchants drop off.')).toBe('plain');
    expect(verdict('I would then run one pricing test.')).toBe('plain');
  });

  it('says what it could not check', () => {
    expect(verdict('Your team cares a lot about small shops.')).toBe('not checked');
    const plan = { doc: 'case_study', tag: 'plan' } as const;
    expect(verdict('Your team has no owner for this step.', undefined, plan)).not.toBe('plain');
    expect(verdict('Your team may have no owner for this step.', undefined, plan)).toBe('plain');
  });

  it('holds a resume line to its own job', () => {
    const line = '• Built the weekly merchant health report used by 40 account managers.';
    const within = 'Cut checkout drop-off from 31% to 22% in two quarters.';
    expect(verdict(line, line.slice(2), { doc: 'resume', within })).toBe('refused');
  });
});

const DRAFT = {
  email: { subject: 'One idea', paragraphs: ['First one.', 'Second one.'] },
  caseStudy: PRODUCT_STUDY,
  resume: { headline: 'Senior Product Manager', summary: null, experience: [], skills: ['SQL'] },
  evidence: [{ sentence: 'First one.', sourceId: 'profile', quote: 'Something in it.' }],
};
const pasted = (text: string) => {
  const read = readPasted(text);
  if ('error' in read) throw new Error(read.error);
  return readShape(read.value);
};

/** The same draft as a person sees it when an AI answers under headings. */
function headed(value: unknown, depth = 2): string {
  if (typeof value !== 'object' || value === null) return String(value ?? '');
  return Object.entries(value)
    .map(([key, item]) => {
      const name = key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
      if (Array.isArray(item)) {
        return typeof item[0] === 'object'
          ? `${'#'.repeat(depth)} ${name}\n${item.map((one, at) => `${at + 1}. ${headed(one, depth + 1).trim()}`).join('\n')}`
          : `${'#'.repeat(depth)} ${name}\n${item.map((one) => `- ${one}`).join('\n')}`;
      }
      return typeof item === 'object' && item !== null
        ? `${'#'.repeat(depth)} ${name}\n${headed(item, depth + 1)}`
        : `**${name}:** ${String(item)}`;
    })
    .join('\n');
}

describe('reading a paste', () => {
  it('takes curly quotes, line breaks in a text, a last comma and names written another way', () => {
    const json = JSON.stringify(DRAFT, null, 1)
      .replace('"First one."', '“First\none.”')
      .replace('"caseStudy"', '"case_study"')
      .replace(/\]\n\}$/, '],\n}');
    const { draft, problems } = pasted(`Sure:\n${json}\nTell me if {anything} is off.`);
    expect(problems).toEqual([]);
    expect(draft?.email.paragraphs[0]).toBe('First one.');
  });

  it('takes the same parts under plain headings', () => {
    const { draft, problems } = pasted(headed(DRAFT));
    expect(problems).toEqual([]);
    expect(draft?.email).toEqual(DRAFT.email);
    expect(draft?.caseStudy).toEqual(readShape(DRAFT).draft?.caseStudy);
    expect(draft?.evidence).toEqual(DRAFT.evidence);
  });

  it('takes out hidden characters and long dashes, and leaves a quote as it is', () => {
    const { draft } = readShape({
      ...DRAFT,
      email: { subject: 'One\u200b idea \u2014 for you', paragraphs: ['A.'] },
      evidence: [{ sentence: 'A.', sourceId: 'profile', quote: 'This \u2014 that' }],
    });
    expect(draft?.email.subject).toBe('One idea, for you');
    expect(draft?.evidence[0]?.quote).toBe('This \u2014 that');
  });
});
