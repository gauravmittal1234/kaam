import { describe, expect, it } from 'vitest';
import { statesFactByRule } from '@/modules/pitch/screen';
import { ENGINEERING_STUDY, PRODUCT_STUDY, SALES_STUDY } from '@/test/studies';
import {
  composeStudy,
  factsOf,
  isWholeStudy,
  itemsOf,
  lensOf,
  minutesToRead,
  parseStudy,
  plainStudy,
  printStudy,
  sectionOf,
  settle,
  stepsOf,
  storedTopicsSchema,
  studyUnits,
  textOf,
  topicsToKeep,
  withoutSentences,
  type Study,
} from './index';

const FOR = 'Tidewater Pay · Senior Product Manager';
const STUDIES: [string, Study][] = [
  ['product', composeStudy(PRODUCT_STUDY, 'product', { madeFor: FOR })],
  ['sales', composeStudy(SALES_STUDY, 'sales', { madeFor: FOR })],
  ['engineering', composeStudy(ENGINEERING_STUDY, 'engineering', { madeFor: FOR })],
];
const product = STUDIES[0]![1];

describe.each(STUDIES)('the %s study', (_name, study) => {
  it('reads back exactly as it was written', () => {
    expect(parseStudy(printStudy(study))).toEqual(study);
  });

  it('states no fact outside the lines that hold facts, by the rules no AI can overrule', () => {
    const plans = studyUnits(study).filter((unit) => unit.tag !== null);
    expect(
      plans.filter((unit) => statesFactByRule(unit.text, ['Lantern Labs'], unit.tag === 'plan')),
    ).toEqual([]);
    expect(plans.length).toBeGreaterThan(30);
  });

  it('stands whichever sentence is taken out, and never leaves half an item', () => {
    for (const { text } of studyUnits(study)) {
      const left = withoutSentences(study, [text]);
      expect(studyUnits(left).map((unit) => unit.text)).not.toContain(text);
      expect(parseStudy(printStudy(left))).toEqual(left);
      expect(sectionOf(left, 'summary')).not.toBeNull();
      for (const step of stepsOf(sectionOf(left, 'plan') ?? { ...study.sections[0]!, lines: [] })) {
        expect(step.name).not.toBe('');
        expect(step.actions.length).toBeGreaterThan(0);
      }
      const measures = sectionOf(left, 'measures');
      for (const item of measures ? itemsOf(measures).items : []) {
        expect(textOf(item, 'counts')).not.toBeNull();
      }
      for (const section of left.sections) expect(section.lines.length).toBeGreaterThan(0);
    }
  });
});

describe('taking sentences out', () => {
  it('takes the source with its fact and the figure with its proof', () => {
    const sourced = settle(product, () => 'tidewater.example');
    const [fact] = factsOf(sectionOf(sourced, 'problem')!);
    expect(fact).toEqual({
      text: 'More than 12,000 merchants use Tidewater checkout.',
      source: 'tidewater.example',
    });
    const left = withoutSentences(sourced, [fact!.text, PRODUCT_STUDY.whyMe.proofs[0]!.did]);
    expect(factsOf(sectionOf(left, 'problem')!)).toHaveLength(2);
    expect(printStudy(left)).not.toContain('31% to 22%');
    expect(printStudy(left)).not.toContain('find the one step where people stop');
  });

  it('says a lost line of the summary again with a sentence that is still there', () => {
    const left = withoutSentences(product, [PRODUCT_STUDY.inShort.problem]);
    expect(textOf(sectionOf(left, 'summary')!.lines, 'problem')).toBe(
      'Think of a home baker who sells to the same families every weekend.',
    );
  });

  it('drops the options when none of them is the picked one any more', () => {
    const left = withoutSentences(product, [PRODUCT_STUDY.options.items[0]!.name]);
    expect(sectionOf(left, 'options')).toBeNull();
    expect(isWholeStudy(left)).toBe(true);
  });

  it('is not worth sending without a plan', () => {
    const actions = PRODUCT_STUDY.plan.phases.slice(1).flatMap((phase) => phase.actions);
    expect(isWholeStudy(withoutSentences(product, actions))).toBe(false);
  });
});

describe('what the program answers for', () => {
  it('drops a figure its sentence does not hold, a source nobody checked and a promised number', () => {
    const text = printStudy(product)
      .replace('In figures: 31% to 22%', 'In figures: 31% to 2%')
      .replace(
        'Fact: More than 12,000 merchants use Tidewater checkout.',
        'Fact: More than 12,000 merchants use Tidewater checkout.\nRead at: nytimes.com',
      )
      .replace(/Starting points and targets: .*/, 'Starting points and targets: From 10% to 90%.');
    const settled = printStudy(settle(parseStudy(text)!, () => null));
    expect(settled).not.toContain('31% to 2%');
    expect(settled).not.toContain('nytimes.com');
    expect(settled).not.toContain('90%');
    expect(settled).toContain('Starting points and targets: Set together in week 1');
  });

  it('keeps the plan inside a quarter and in order, and picks exactly one option', () => {
    const study = composeStudy(
      {
        ...PRODUCT_STUDY,
        options: {
          ...PRODUCT_STUDY.options,
          items: PRODUCT_STUDY.options.items.map((item) => ({ ...item, isPicked: true })),
        },
        plan: {
          headline: 'Plan — with a dash.',
          phases: [
            { ...PRODUCT_STUDY.plan.phases[1]!, fromWeek: 9, toWeek: 40 },
            { ...PRODUCT_STUDY.plan.phases[0]!, fromWeek: 0, toWeek: -2 },
          ],
        },
      },
      'product',
      { madeFor: FOR },
    );
    const plan = sectionOf(study, 'plan')!;
    expect(plan.headline).toBe('Plan, with a dash');
    expect(stepsOf(plan).map((step) => step.weeks)).toEqual([
      [1, 1],
      [9, 13],
    ]);
    const options = itemsOf(sectionOf(study, 'options')!).items;
    expect(options.map((item) => item[0]!.key)).toEqual(['picked', 'other', 'other']);
  });

  it('never speaks of a role where none is posted', () => {
    const study = composeStudy(PRODUCT_STUDY, 'product', { madeFor: 'Tidewater', isDirect: true });
    expect(printStudy(study)).toContain('## Why this, for you: ');
  });
});

describe('other texts', () => {
  it('leaves an older case study as it is', () => {
    const old = 'What I noticed\n\nMore than 12,000 merchants use it.';
    expect(parseStudy(old)).toBeNull();
    expect(plainStudy(old)).toBe(old);
  });

  it('keeps words it does not know as paragraphs', () => {
    const study = parseStudy('Before.\n## The plan: Go\nWeeks 1 to 2: Look\nDo: Look\nOdd: line')!;
    expect(printStudy(study)).toContain('Before.');
    expect(printStudy(study)).toContain('Odd: line');
  });

  it('reads in a few minutes', () => {
    expect(minutesToRead(product)).toBeGreaterThanOrEqual(3);
    expect(minutesToRead(product)).toBeLessThanOrEqual(5);
  });
});

describe('the kind of work', () => {
  it.each([
    ['Senior Product Manager, Checkout', 'product'],
    ['Product Marketing Manager', 'marketing'],
    ['Product Designer', 'design'],
    ['Backend Engineer', 'engineering'],
    ['Sales Engineer', 'sales'],
    ['Area Sales Manager', 'sales'],
    ['Data Analyst', 'data'],
    ['Customer Success Manager', 'support'],
    ['Accounts Payable Lead', 'finance'],
    ['Talent Partner', 'hr'],
    ['City Operations Manager', 'operations'],
    ['Editor', 'general'],
  ])('%s is %s', (title, lens) => expect(lensOf(title)).toBe(lens));

  it('names the parts in the words of that work', () => {
    expect(STUDIES[1]![1].sections.map((section) => section.name)).toContain('The first 90 days');
    expect(STUDIES[2]![1].sections.map((section) => section.name)).toContain('What could break');
  });
});

describe('the topics', () => {
  const topic = (title: string) => ({
    title,
    because: 'Because.',
    company: 'strong' as const,
    role: 'fair' as const,
    candidate: 'weak' as const,
  });

  it('keeps the picked one first and two others', () => {
    const kept = topicsToKeep({ weighed: ['A', 'B', 'C', 'D'].map(topic), picked: 3 });
    expect(kept.weighed.map((item) => item.title)).toEqual(['D', 'A', 'B']);
    expect(kept.picked).toBe(0);
    expect(topicsToKeep({ weighed: [topic('A')], picked: 9 }).weighed).toHaveLength(1);
  });

  it('reads anything it does not know as none', () => {
    expect(storedTopicsSchema.parse({ old: true })).toBeNull();
    expect(storedTopicsSchema.parse(null)).toBeNull();
  });
});
