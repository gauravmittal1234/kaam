import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  composeStudy,
  parseStudy,
  printStudy,
  type LensKey,
  type StudyDraft,
} from '@/modules/study';
import { ENGINEERING_STUDY, PRODUCT_STUDY, SALES_STUDY } from '@/test/studies';
import { pitchCaseStudyFile } from './pitch-files';

const pagesOf = (bytes: Uint8Array) =>
  (new TextDecoder('latin1').decode(bytes).match(/\/Type \/Page\b/g) ?? []).length;

const bodyOf = (draft: StudyDraft, lens: LensKey) =>
  printStudy(composeStudy(draft, lens, { madeFor: 'Tidewater Pay, Senior Product Manager' }));

async function draw(name: string, title: string, body: string, contact = 'asha@example.test') {
  const file = await pitchCaseStudyFile({
    candidateName: name,
    caseStudyTitle: title,
    caseStudyBody: body,
    resumeBody: 'x',
    resumeContact: [{ kind: 'email', text: contact, href: null }],
  });
  // STUDY_PDF_OUT=<folder> keeps them, to be looked at.
  if (process.env.STUDY_PDF_OUT)
    writeFileSync(`${process.env.STUDY_PDF_OUT}/${title.slice(0, 12)}.pdf`, file.bytes);
  return file.bytes;
}

/** Every sentence at the length the longest answers have. */
const longer = (draft: StudyDraft): StudyDraft => {
  const more = (text: string) => `${text} ${text}`.slice(0, 280).replace(/\s+\S*$/, '.');
  const { inShort, problem, whyMe, options, plan, risks } = draft;
  return {
    ...draft,
    inShort: {
      problem: more(inShort.problem),
      proposal: more(inShort.proposal),
      firstResult: more(inShort.firstResult),
    },
    problem: { ...problem, whoFeelsIt: more(problem.whoFeelsIt), mayCost: more(problem.mayCost) },
    whyMe: { ...whyMe, proofs: whyMe.proofs.map((p) => ({ ...p, helpsHere: more(p.helpsHere) })) },
    options: {
      ...options,
      items: options.items.map((o) => ({ ...o, what: more(o.what), why: more(o.why) })),
    },
    plan: {
      ...plan,
      phases: plan.phases.map((p) => ({
        ...p,
        actions: p.actions.map(more),
        byThen: more(p.byThen),
      })),
    },
    risks: risks.map((r) => ({ risk: more(r.risk), answer: more(r.answer) })),
  };
};

describe('the case study as a file', () => {
  it.each([
    ['product', PRODUCT_STUDY],
    ['sales', SALES_STUDY],
    ['engineering', ENGINEERING_STUDY],
  ] as const)(
    'of a %s role is two to four pages, and the same bytes twice',
    async (lens, draft) => {
      const body = bodyOf(draft, lens);
      const one = await draw('Asha Sample', draft.title, body);
      expect(pagesOf(one)).toBeGreaterThanOrEqual(2);
      expect(pagesOf(one)).toBeLessThanOrEqual(4);
      const again = await draw('Asha Sample', draft.title, body);
      expect(Buffer.from(one).equals(Buffer.from(again))).toBe(true);
      const moved = await draw('Asha Sample', draft.title, body, 'other@example.test');
      expect(Buffer.from(one).equals(Buffer.from(moved))).toBe(false);
    },
  );

  it('holds what is left of a study, and a very long one under a very long name', async () => {
    const short =
      '## The problem\nPeople may stop.\n\n## The plan\nWeek 1: Look\nDo: Ask ten shops.';
    expect(parseStudy(short)).not.toBeNull();
    expect(pagesOf(await draw('Li', 'Short one', short))).toBe(1);
    const title =
      'Long: let every returning customer of every small shop pay in one tap, whatever they used the last time they came';
    const long = await draw(
      'Asha Venkatanarasimharajuvaripeta Sample-Krishnamurthy',
      title,
      bodyOf(longer(PRODUCT_STUDY), 'product'),
    );
    expect(pagesOf(long)).toBeLessThanOrEqual(5);
  });
});
