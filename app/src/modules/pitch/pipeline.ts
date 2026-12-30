import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { getLogger } from '@/lib/logger';
import { getEmailRules, signOffFor } from '@/modules/email-rules';
import { getCompanyResearch, researchCompany, type CompanyResearch } from '@/modules/research';
import {
  composeStudy,
  isWholeStudy,
  lensOf,
  parseStudy,
  printStudy,
  storedTopicsSchema,
  tidyTitle,
  topicsToKeep,
  type StudyTopics,
} from '@/modules/study';
import { LlmError } from '@/ports/llm';
import { checkUnits } from './claims';
import { recheckByRule } from './own/recheck';
import { madeForLine, settleStudy } from './study';
import {
  ATTACHMENT_LINE,
  checkedUnits,
  greetingLine,
  loadContext,
  recordNames,
  trackedUnits,
  type PitchContext,
} from './context';
import { keepWhyNow, NO_POSTING_LINE, claimsAJob, withoutJobClaims, withWhyNow } from './direct';
import { writeDraft, type PitchDraft } from './generate';
import { discoverRecipients } from './people';
import {
  currentVersions,
  insertClaims,
  insertVersion,
  inTransaction,
  loadClaims,
  loadPitchById,
  loadRecipients,
  loadRun,
  loadVersions,
  markVersionChecked,
  replaceRecipient,
  retireClaims,
  updatePitch,
  updateRun,
  type NewRecipient,
} from './queries';
import { planRecipients, tierForSizeBand } from './recipients';
import { buildTailoredResume, guardResumeText } from './resume';
import { DOC_KINDS, type DocKind, type PitchStage, type SizeTier } from './schema';
import { joinParagraphs, paragraphsOf, removeSentences } from './text';
import {
  MAX_FIX_ROUNDS,
  MIN_CASE_STUDY_SENTENCES,
  MIN_EMAIL_SENTENCES,
  type CheckedClaim,
  type UnitRef,
} from './types';

/**
 * The background work behind a pitch: research, drafting, the claims check with its
 * remove-and-check-again loop, and the re-check a candidate asks for after editing.
 *
 * The rule this file exists to keep: an AI draft becomes "needs review" only when every
 * sentence has been reported on and every claim found in it is supported by a quote that
 * literally exists in a source we hold.
 */

/** A failure with a sentence that is safe to show the candidate. */
export class PitchFailure extends Error {
  constructor(readonly publicMessage: string) {
    super(publicMessage);
    this.name = 'PitchFailure';
  }
}

export const FAILURE_MESSAGES = {
  unsupported:
    'We could not write a pitch in which every claim is backed by your profile or a source we hold. Nothing unchecked was kept. Try again.',
  tooShort:
    'After removing what could not be backed by evidence, too little was left to be worth sending. Try again.',
  aiDown: 'The AI service did not answer. Try again in a few minutes.',
  aiOff: 'Drafting is switched off right now.',
  aiLimit: 'Rolish has reached its limit of AI work for today. Try again tomorrow.',
  badDraft: 'The AI’s draft could not be used. Try again.',
  nothingRead:
    'We could not read this company’s website, so there is nothing true to build an idea on. Try again later, or write to another company.',
  gone: 'This role or your profile is no longer available, so the pitch could not be drafted.',
  generic: 'Drafting did not work. Try again.',
  recheck: 'The re-check did not finish. Your text is unchanged. Try again.',
} as const;

export function publicMessage(error: unknown, fallback: string): string {
  if (error instanceof PitchFailure) return error.publicMessage;
  if (error instanceof LlmError) {
    if (error.kind === 'not_supported') return FAILURE_MESSAGES.aiOff;
    if (error.kind === 'over_budget') return FAILURE_MESSAGES.aiLimit;
    if (error.kind === 'invalid_output') return FAILURE_MESSAGES.badDraft;
    return FAILURE_MESSAGES.aiDown;
  }
  return fallback;
}

export type Docs = Record<DocKind, { title: string | null; body: string }>;

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export function composeDocs(
  draft: Pick<PitchDraft, 'email' | 'caseStudy' | 'resume'>,
  context: PitchContext,
  greeting: string,
  signOff: string,
): Docs {
  const { profile } = context;
  return {
    email: {
      title: oneLine(draft.email.subject),
      body: joinParagraphs([greeting, ...draft.email.paragraphs.map(oneLine), signOff]),
    },
    case_study: {
      title: tidyTitle(draft.caseStudy.title),
      body: printStudy(
        composeStudy(draft.caseStudy, lensOf(context.role.title), {
          madeFor: madeForLine(context.role),
          isDirect: context.role.isDirect,
        }),
      ),
    },
    resume: { title: null, body: buildTailoredResume(draft.resume, profile).text },
  };
}

/** Titles written here from stored facts when the AI's own title could not be backed. */
export function fallbackTitle(kind: DocKind, role: PitchContext['role']): string {
  if (role.isDirect) return `An idea for ${oneLine(role.companyName).slice(0, 110)}`;
  const title = oneLine(role.title).slice(0, 110);
  return kind === 'email' ? `About the ${title} role` : `An idea for the ${title} role`;
}

/**
 * For a company with no posting: take out what claims a job exists or calls something news,
 * and put in "why now" if the company's own page backs it. All before the claims check.
 */
export function composeDirect(
  docs: Docs,
  draft: Pick<PitchDraft, 'whyNow'>,
  context: PitchContext,
  now: Date,
): Docs {
  if (!context.role.isDirect) return docs;
  const clean = (kind: 'email' | 'case_study') => {
    const { title, body } = docs[kind];
    return {
      title: title && !claimsAJob(title) ? title : fallbackTitle(kind, context.role),
      body: withoutJobClaims(kind, body),
    };
  };
  const why = keepWhyNow(draft.whyNow ?? null, context.sources, now);
  const email = clean('email');
  return {
    ...docs,
    email: why ? { ...email, body: withWhyNow(email.body, why) } : email,
    case_study: clean('case_study'),
  };
}

function unitsOf(docs: Partial<Docs>, context: PitchContext, skip: Set<string>): UnitRef[] {
  return DOC_KINDS.flatMap((doc) =>
    checkedUnits(doc, docs[doc] ?? { title: null, body: '' }, context.profile).filter(
      (unit) => !skip.has(unit.text),
    ),
  );
}

/**
 * Check the draft; remove every sentence with a claim that is not supported, or that the
 * check did not report on; check what is left again. Returns the clean text and its claims,
 * or throws when something unsupported survives the last round. Works on whichever of the
 * documents it is given, so a single email (a follow-up, a reply) is held to the same rule.
 */
export async function checkAndFix<T extends Partial<Docs>>(
  docs: T,
  context: PitchContext,
): Promise<{ docs: T; claims: CheckedClaim[] }> {
  let current: Partial<Docs> = docs;
  const ourTitles = new Set<string>();
  /**
   * A structured case study is long, and taking a sentence out of it adds no words. So what has
   * passed once stays passed: it is not paid for again, and a second opinion cannot wear it down.
   */
  const isStudy = parseStudy(docs.case_study?.body ?? '') !== null;
  let studyClaims: CheckedClaim[] | null = null;
  for (let round = 0; ; round += 1) {
    const units = unitsOf(current, context, ourTitles).filter(
      (unit) => !(studyClaims && unit.doc === 'case_study'),
    );
    const result = await checkUnits(units, context.sources, {
      entities: recordNames(context.profile),
    });
    if (isStudy && !studyClaims) {
      studyClaims = result.claims.filter((claim) => claim.doc === 'case_study');
    } else if (studyClaims) {
      result.claims.push(...studyClaims);
    }
    const bad: UnitRef[] = [
      ...result.claims
        .filter((claim) => claim.status !== 'supported')
        .map(({ doc, sentence }) => ({ doc, text: sentence })),
      ...result.uncovered,
    ];
    if (bad.length === 0)
      return { docs: withSources(current, result.claims) as T, claims: result.claims };
    if (round >= MAX_FIX_ROUNDS) throw new PitchFailure(FAILURE_MESSAGES.unsupported);

    const next = { ...current };
    for (const kind of DOC_KINDS) {
      const remove = bad.filter((unit) => unit.doc === kind).map((unit) => unit.text);
      const document = current[kind];
      if (remove.length === 0 || !document) continue;
      let { title } = document;
      if (title !== null && remove.includes(title)) {
        title = fallbackTitle(kind, context.role);
        ourTitles.add(title);
      }
      next[kind] = { title, body: removeSentences(kind, document.body, remove) };
    }
    if (studyClaims && next.case_study) {
      // What is left of the study was all checked: only claims of what is still there are kept.
      const left = new Set(trackedUnits('case_study', next.case_study, context.profile));
      studyClaims = studyClaims.filter(
        (claim) => claim.status === 'supported' && left.has(claim.sentence),
      );
    }
    current = next;
    const isOnlyStudy = bad.every((unit) => unit.doc === 'case_study');
    if (isStudy && isOnlyStudy) {
      const others = result.claims.filter((claim) => claim.doc !== 'case_study');
      const claims = [...others, ...(studyClaims ?? [])];
      return { docs: withSources(current, claims) as T, claims };
    }
  }
}

/** Beside each fact, where it was read: written here from the check, never by the AI. */
export function withSources(docs: Partial<Docs>, claims: CheckedClaim[]): Partial<Docs> {
  const study = parseStudy(docs.case_study?.body ?? '');
  if (!docs.case_study || !study) return docs;
  const body = printStudy(settleStudy(study, claims));
  return { ...docs, case_study: { ...docs.case_study, body } };
}

/**
 * Say what is attached, before the closing ask, unless the email already does, and that it
 * answers no posting when there is none.
 */
export function withProgramLines(docs: Docs, { isDirect }: PitchContext['role']): Docs {
  const lines = [
    ...(isDirect ? [NO_POSTING_LINE] : []),
    ...(/\battached\b/i.test(docs.email.body) ? [] : [ATTACHMENT_LINE]),
  ];
  if (lines.length === 0) return docs;
  const paragraphs = paragraphsOf(docs.email.body);
  // The last two are the ask and the name.
  paragraphs.splice(Math.max(1, paragraphs.length - 2), 0, lines.join(' '));
  return { ...docs, email: { ...docs.email, body: joinParagraphs(paragraphs) } };
}

export function assertWorthSending(docs: Docs, context: PitchContext): void {
  const count = (kind: DocKind) =>
    trackedUnits(kind, { title: null, body: docs[kind].body }, context.profile).length;
  const study = parseStudy(docs.case_study.body);
  if (
    count('email') < MIN_EMAIL_SENTENCES ||
    count('case_study') < MIN_CASE_STUDY_SENTENCES ||
    (study && !isWholeStudy(study))
  ) {
    throw new PitchFailure(FAILURE_MESSAGES.tooShort);
  }
  if (guardResumeText(docs.resume.body, context.profile).length > 0) {
    throw new PitchFailure(FAILURE_MESSAGES.unsupported);
  }
}

export async function readResearch(
  companyId: number,
  signal: AbortSignal | undefined,
): Promise<CompanyResearch | null> {
  if (getConfig().adapters.webResearch === 'off') return getCompanyResearch(companyId);
  try {
    return await researchCompany(companyId, { signal });
  } catch (error) {
    // The pitch can still be written from the job post and the profile.
    getLogger().warn('pitch.research_failed', { companyId, err: error });
    return getCompanyResearch(companyId);
  }
}

export function greetingFor(
  tier: SizeTier | null,
  recipients: NewRecipient[],
  isDirect: boolean,
): string {
  const plan = planRecipients(
    tier,
    recipients.map((recipient, index) => ({ ...recipient, id: index })),
    isDirect,
  );
  return greetingLine(plan.to?.fullName);
}

export interface RunOptions {
  now?: Date;
  signal?: AbortSignal;
}

/**
 * Draft a pitch the candidate asked for. Safe to run twice: it only acts on a pitch that
 * is still "drafting", and ends in "needs review" or "failed", never anything in between.
 */
export async function runPitchGeneration(
  pitchId: number,
  runId: number,
  options: RunOptions = {},
): Promise<void> {
  const log = getLogger().child({ pitchId, runId });
  const [pitch, run] = await Promise.all([loadPitchById(pitchId), loadRun(runId)]);
  if (!pitch || !run || run.pitchId !== pitchId || run.kind !== 'generate') return;
  // Their own AI writes this one: no paid call is ever made for it.
  if (pitch.writer === 'own_ai') return;
  if (pitch.status !== 'drafting' || run.status === 'done' || run.status === 'failed') return;

  const db = getDb();
  const stage = (value: PitchStage) => updatePitch(db, pitchId, { stage: value });
  try {
    await updateRun(db, runId, { status: 'running' });
    await stage('research');
    const research = await readResearch(pitch.companyId, options.signal);
    const context = await loadContext(pitch, research);
    if (!context) throw new PitchFailure(FAILURE_MESSAGES.gone);

    // Checked before anything is paid for: with no posting, its pages are all there is.
    if (context.role.isDirect && !context.sources.some((source) => source.kind === 'web_page')) {
      throw new PitchFailure(FAILURE_MESSAGES.nothingRead);
    }

    const existing = await loadRecipients(pitchId);
    const tier = pitch.sizeTier ?? tierForSizeBand(context.company?.facts.sizeBand.value ?? null);
    const discovered =
      existing.length === 0
        ? await discoverRecipients(context.role, context.company, context.research, {
            userId: pitch.userId,
            tier,
            signal: options.signal,
          })
        : [];

    await stage('writing');
    const now = options.now ?? new Date();
    const rules = await getEmailRules(pitch.userId);
    const topics = storedTopicsSchema.parse(pitch.studyTopics);
    const wantedAt = topics?.weighed.findIndex((topic) => topic.title === pitch.wantedTopic) ?? -1;
    const draft = await writeDraft(context.profile, context.sources, {
      title: context.role.title,
      isDirect: context.role.isDirect,
      rules,
      topic: topics?.weighed[wantedAt] ?? null,
    });
    const keptTopics: StudyTopics | null = draft.topics
      ? topicsToKeep(draft.topics)
      : topics && { ...topics, picked: Math.max(0, wantedAt) };
    const docs = composeDirect(
      composeDocs(
        draft,
        context,
        greetingFor(tier, existing.length > 0 ? existing : discovered, pitch.isDirect),
        signOffFor(context.profile.fullName, rules),
      ),
      draft,
      context,
      now,
    );

    await stage('checking');
    const result = await checkAndFix(docs, context);
    assertWorthSending(result.docs, context);
    const checked = { ...result, docs: withProgramLines(result.docs, context.role) };

    await inTransaction(async (tx) => {
      const fresh = await loadPitchById(pitchId, tx);
      if (!fresh || fresh.status !== 'drafting') return;
      const held = currentVersions(await loadVersions(pitchId, tx));
      for (const kind of DOC_KINDS) {
        const versionId = await insertVersion(tx, {
          pitchId,
          kind,
          versionNo: (held[kind]?.versionNo ?? 0) + 1,
          author: 'ai',
          title: checked.docs[kind].title,
          body: checked.docs[kind].body,
          uncheckedSentences: [],
          checkedAt: now,
          createdAt: now,
        });
        await insertClaims(
          tx,
          pitchId,
          versionId,
          checked.claims.filter((claim) => claim.doc === kind),
          now,
        );
      }
      for (const recipient of discovered) await replaceRecipient(tx, pitchId, recipient, now);
      await updatePitch(tx, pitchId, {
        status: 'needs_review',
        stage: 'done',
        failure: null,
        studyTopics: keptTopics,
        wantedTopic: null,
        ...(fresh.sizeTier === null && tier ? { sizeTier: tier, sizeTierSource: 'company' } : {}),
      });
      await updateRun(tx, runId, { status: 'done', finishedAt: now });
    });
    log.info('pitch.generated', { claims: checked.claims.length });
  } catch (error) {
    const message = publicMessage(error, FAILURE_MESSAGES.generic);
    if (!(error instanceof PitchFailure) && !(error instanceof LlmError)) {
      log.error('pitch.generation_failed', { err: error });
    } else {
      log.warn('pitch.generation_failed', {
        reason: error instanceof LlmError ? error.kind : 'unsupported',
      });
    }
    await inTransaction(async (tx) => {
      const fresh = await loadPitchById(pitchId, tx);
      if (fresh?.status === 'drafting') {
        // Writing about another topic did not work: what they had is still there, untouched.
        const held = fresh.wantedTopic ? currentVersions(await loadVersions(pitchId, tx)) : {};
        const hasOld = Object.keys(held).length === DOC_KINDS.length;
        await updatePitch(tx, pitchId, {
          status: hasOld ? 'needs_review' : 'failed',
          ...(hasOld ? { stage: 'done' as const } : {}),
          failure: message,
          wantedTopic: null,
        });
      }
      await updateRun(tx, runId, { status: 'failed', finishedAt: new Date(), error: message });
    });
  }
}

/**
 * Run the claims check again on the current text of every document, after the candidate
 * edited. Nothing is removed or re-written: their words stay, each claim gets its verdict,
 * and sentences the check did not report on stay "not checked".
 */
export async function runPitchRecheck(
  pitchId: number,
  runId: number,
  options: RunOptions = {},
): Promise<void> {
  const log = getLogger().child({ pitchId, runId });
  const [pitch, run] = await Promise.all([loadPitchById(pitchId), loadRun(runId)]);
  if (!pitch || !run || run.pitchId !== pitchId || run.kind !== 'recheck') return;
  if (pitch.checkStatus !== 'running' || run.status === 'done' || run.status === 'failed') return;

  const db = getDb();
  try {
    await updateRun(db, runId, { status: 'running' });
    const context = await loadContext(pitch);
    if (!context) throw new PitchFailure(FAILURE_MESSAGES.gone);
    const held = currentVersions(await loadVersions(pitchId));
    const versions = DOC_KINDS.flatMap((kind) => (held[kind] ? [held[kind]] : []));
    const units: UnitRef[] = versions.flatMap((version) =>
      checkedUnits(version.kind, version, context.profile),
    );
    const result =
      pitch.writer === 'own_ai'
        ? recheckByRule(units, versions, await loadClaims(versions.map(({ id }) => id)), context)
        : await checkUnits(units, context.sources, { entities: recordNames(context.profile) });

    const now = options.now ?? new Date();
    await inTransaction(async (tx) => {
      // An edit made while the check ran is newer than what was checked: leave it be.
      const latest = currentVersions(await loadVersions(pitchId, tx));
      const same = versions.filter((version) => latest[version.kind]?.id === version.id);
      await retireClaims(
        tx,
        same.map((version) => version.id),
        now,
      );
      for (const version of same) {
        await insertClaims(
          tx,
          pitchId,
          version.id,
          result.claims.filter((claim) => claim.doc === version.kind),
          now,
        );
        await markVersionChecked(
          tx,
          version.id,
          result.uncovered.filter((unit) => unit.doc === version.kind).map((unit) => unit.text),
          now,
        );
      }
      await updatePitch(tx, pitchId, { checkStatus: 'idle' });
      await updateRun(tx, runId, { status: 'done', finishedAt: now });
    });
  } catch (error) {
    const message = publicMessage(error, FAILURE_MESSAGES.recheck);
    if (!(error instanceof PitchFailure) && !(error instanceof LlmError)) {
      log.error('pitch.recheck_failed', { err: error });
    }
    await inTransaction(async (tx) => {
      await updatePitch(tx, pitchId, { checkStatus: 'failed' });
      await updateRun(tx, runId, { status: 'failed', finishedAt: new Date(), error: message });
    });
  }
}
