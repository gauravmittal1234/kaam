import { z } from 'zod';
import { getConfig } from '@/lib/config';
import { workText } from '@/lib/engagement';
import { errors } from '@/lib/errors';
import { moneyInWords } from '@/lib/rupees';
import { loadCompanyStandings } from '@/modules/companies';
import { listSessions, type SessionView } from '@/modules/insiders';
import {
  getMatchReadiness,
  getMatchWithoutPay,
  listMatchesWithoutPay,
  type MatchReadiness,
  type MatchReason,
} from '@/modules/matching';
import { whereText } from '@/modules/matching/format';
import {
  getConversation,
  getTrackerPitch,
  listConversations,
  listTracker,
  saveDraft,
  saveReplyDraft,
  setStage,
} from '@/modules/outreach';
import { MANUAL_STAGES } from '@/modules/outreach/constants';
import {
  MESSAGE_BODY_LIMIT,
  PENDING_STATUSES,
  REPLY_CATEGORY_LABEL,
  STAGE_LABEL,
  stageName,
  TRACKER_STAGES,
  type MessageView,
} from '@/modules/outreach/types';
import {
  fixOwnDraft,
  getOwnBrief,
  getOwnProblems,
  getPitch,
  listPitches,
  pasteOwnDraft,
  saveOwnDraft,
  startPitch,
  type PitchStage,
  type PitchStatus,
  type SaveResult,
  type Writer,
} from '@/modules/pitch';
import { DOC_LIMITS } from '@/modules/pitch/types';
import { getPitchRoute, routeText } from '@/modules/pitch-routes';
import { getConfirmedProfile, getPreferences } from '@/modules/profile';
import { getRole, INDIA_CITIES } from '@/modules/roles';
import { plainStudy } from '@/modules/study/read';
import {
  ADDRESS_HIDDEN,
  clean,
  line,
  NUMBER_HIDDEN,
  OUTSIDE_NOTICE,
  outsideText,
  withoutContacts,
} from './outside-text';

/**
 * What a connected assistant can do. Two kinds of tool: `read`, and `draft`, which leaves
 * something waiting on a Rolish screen. No tool sends, approves, books, pays, deletes or
 * changes the profile, and `no-sending.test.ts` fails if any code reachable from here can.
 *
 * No answer may depend on the person's private minimum or current pay: matches are read only
 * through the two functions that leave pay out.
 *
 * Every tool gets the person from the access token, never from its input, and reads only
 * through functions that take that person's id.
 */

/** Said of a pitch that answers no posting, so that nobody speaks of a job there. */
const NO_POSTED_JOB = 'none: the person wrote to the company with an idea';

export type RecordType = 'role' | 'pitch' | 'tracker' | 'conversation' | 'session';

export interface ToolContext {
  userId: number;
  now: Date;
}

export interface ToolAnswer {
  data: Record<string, unknown>;
  /** What was read or changed, for the record of calls. Ids only. */
  records?: { type: RecordType; ids: number[] };
  /** A follow-up or reply this call wrote, to be marked as the assistant's. */
  wrote?: { messageId: number; body: string };
}

export interface Tool {
  name: string;
  title: string;
  description: string;
  level: 'read' | 'draft';
  input: z.ZodObject;
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
  run: (input: unknown, context: ToolContext) => Promise<ToolAnswer>;
}

const READ = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

function tool<Shape extends z.ZodRawShape>(definition: {
  name: string;
  title: string;
  description: string;
  level: Tool['level'];
  input: Shape;
  annotations: Tool['annotations'];
  run: (
    input: z.output<z.ZodObject<Shape, z.core.$strict>>,
    context: ToolContext,
  ) => Promise<ToolAnswer>;
}): Tool {
  const input = z.strictObject(definition.input);
  return {
    ...definition,
    input,
    run: async (raw, context) => {
      const parsed = input.safeParse(raw ?? {});
      if (!parsed.success) {
        const [issue] = parsed.error.issues;
        const where = issue?.path.join('.');
        throw errors.validation(
          `${where ? `${where}: ` : ''}${issue?.message ?? 'The input could not be read.'}`,
        );
      }
      return definition.run(parsed.data, context);
    },
  };
}

// --- shared pieces ------------------------------------------------------------------

const LIST_SIZE = 20;
const JOB_POST_CHARS = 6000;
const MESSAGE_CHARS = 3000;
const MESSAGES_A_PAGE = 10;

const id = (what: string) =>
  z.number().int().positive().max(2_147_483_647).describe(`The ${what}, from a list tool.`);
const page = z.number().int().min(1).max(1000).default(1).describe('Page of the list, from 1.');
const body = z
  .string()
  .min(1)
  .max(MESSAGE_BODY_LIMIT)
  .describe(`The whole message as plain text, up to ${MESSAGE_BODY_LIMIT} characters.`);
const replaceExisting = z
  .boolean()
  .default(false)
  .describe('Set true only if the person agreed to replace the draft that is already there.');

const screen = (path: string) => `${getConfig().appUrl}${path}`;

/** A moment in India time, with its offset. */
const time = (date: Date | null) =>
  date && `${new Date(date.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 19)}+05:30`;

function pageOf<T>(items: T[], number: number, size = LIST_SIZE) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  return {
    items: items.slice((number - 1) * size, number * size),
    paging: { page: number, pages, total: items.length },
  };
}

const reasonsOf = (reasons: MatchReason[]) =>
  reasons.map((reason) => ({ kind: reason.kind, text: line(reason.text, 300) }));

const NOT_READY: Record<Exclude<MatchReadiness['status'], 'ready'>, string> = {
  no_profile: 'There are no matches yet: the profile has to be confirmed in Rolish first.',
  no_preferences: 'There are no matches yet: preferences have to be saved in Rolish first.',
  no_sync: 'There are no matches yet: no job posts have been read so far.',
  computing: 'Matches are being worked out. Try again in a minute.',
};

async function notReady(userId: number): Promise<{ note?: string }> {
  const readiness = await getMatchReadiness(userId);
  return readiness.status === 'ready' ? {} : { note: NOT_READY[readiness.status] };
}

/** Every person's answers carry this, whatever they saved, so it says nothing about them. */
const PAY_LEFT_OUT =
  'Pay is left out of the score, the reasons and the list. The person can see in Rolish how posted pay compares with what they want.';

/** The address of the pitch page holds a private key, so an assistant sees a stand-in. */
const LINK_STAND_IN = '[link to your pitch page]';
const hideLink = (text: string, url: string | undefined) =>
  url ? text.replaceAll(url, LINK_STAND_IN) : text;
const restoreLink = (text: string, url: string | undefined) =>
  url ? text.replaceAll(LINK_STAND_IN, url) : text;

/** The candidate's own message, without contact details, cut to a length. */
const ownText = (text: string | null, url: string | undefined, max = MESSAGE_CHARS) => {
  if (text === null) return null;
  const whole = withoutContacts(hideLink(clean(text), url));
  return { text: whole.slice(0, max), ...(whole.length > max ? { is_cut: true } : {}) };
};

/** What an assistant wants to save. A stand-in it read here must not end up in an email. */
function textToSave(text: string, url: string | undefined): string {
  if (text.includes(ADDRESS_HIDDEN) || text.includes(NUMBER_HIDDEN)) {
    throw errors.validation(
      `The text still has “${ADDRESS_HIDDEN}” or “${NUMBER_HIDDEN}” in it, where Rolish left out a contact detail. Take that part out; the person can add it in Rolish.`,
    );
  }
  return restoreLink(clean(text), url);
}

/**
 * Google limits passing what a Gmail mailbox holds on to other AI tools. Until that is
 * settled, only mail from a stand-in mailbox is shared. Held back with a reply is what is
 * made from it: the sender's name, the kind the AI gave it, and the answers to it, which
 * may repeat it whoever typed them.
 */
const mayShareReplies = () =>
  ['dev', 'fake'].includes(getConfig().adapters.mail) || getConfig().mcp.shareGmailText;
const REPLY_HELD = 'Not shared with assistants. Read it in Rolish.';

const WAITS = 'waiting_for_your_approval';
const NOTHING_SENT =
  'Nothing was sent. The person has to read it, approve it and press Send in Rolish.';

const isWaiting = (message: MessageView) => PENDING_STATUSES.includes(message.status);

interface NamedCompany {
  companyId: number;
  companyName: string;
}

/**
 * How a company is named in every answer: with the domain Rolish checked, and said to be not
 * reviewed when it is not, or while it is on hold. Its name may be only a claim until then.
 */
async function nameCompanies(items: NamedCompany[]) {
  const standings = await loadCompanyStandings(items.map((item) => item.companyId));
  return ({ companyId, companyName }: NamedCompany) => {
    const standing = standings.get(companyId);
    return {
      company: line(companyName, 120),
      company_domain: line(standing?.domain ?? null, 255),
      company_review: standing?.isReviewed
        ? null
        : standing?.isPrivate
          ? 'named by the person themselves; not checked by Rolish'
          : 'not reviewed by Rolish',
    };
  };
}
const nameCompany = async (item: NamedCompany) => (await nameCompanies([item]))(item);

const PITCH_NOT_FOUND = 'That pitch was not found.';
const CONVERSATION_NOT_FOUND = 'That conversation was not found. It starts once a pitch is sent.';

// --- the tools ----------------------------------------------------------------------

/** A pitch the person left to their own AI, with everything read and nothing written yet. */
const isReadyToWrite = (pitch: { status: PitchStatus; stage: PitchStage; writer: Writer }) =>
  pitch.writer === 'own_ai' && pitch.status === 'drafting' && pitch.stage === 'waiting';
const statusOf = (pitch: { status: PitchStatus; stage: PitchStage; writer: Writer }) =>
  isReadyToWrite(pitch) ? 'ready_for_your_ai' : pitch.status;
const NEXT_WRITE =
  'It waits for you to write it. Call get_writing_brief with this pitch_id, then save_pitch_draft.';

/** What came of a draft an assistant handed in. A refusal is an answer to act on, not a failure. */
const saveAnswer = (pitchId: number, result: SaveResult): ToolAnswer => ({
  data: result.isSaved
    ? {
        saved: true,
        left_out: result.notes,
        sentences_not_checked: result.uncheckedCount,
        next_step:
          'The draft waits in Rolish. The person reads it, changes what they like and approves it there. Nothing was sent.',
        review_in_rolish: screen(`/pitches/${pitchId}`),
      }
    : {
        saved: false,
        about_outside_text: OUTSIDE_NOTICE,
        to_fix: result.problems,
        next_step: result.isHeld
          ? 'The draft is kept but not in the pitch yet. Put each sentence right with fix_pitch_draft: say only what a line of the brief says, quote that line, or take the sentence out.'
          : 'Nothing was kept. Put these points right and call save_pitch_draft with the whole draft again.',
      },
  records: { type: 'pitch', ids: [pitchId] },
});
const WRITES = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false,
};

export const TOOLS: Tool[] = [
  tool({
    name: 'get_my_profile',
    title: 'Read your profile',
    description:
      'The profile and job preferences the person confirmed in Rolish. Pay expectations are private and never included.',
    level: 'read',
    input: {},
    annotations: READ,
    run: async (_input, { userId }) => {
      const [profile, wanted] = await Promise.all([
        getConfirmedProfile(userId),
        getPreferences(userId),
      ]);
      return {
        data: {
          profile: profile && {
            full_name: line(profile.fullName),
            headline: line(profile.headline, 300),
            location: line(profile.location),
            summary: profile.summary && withoutContacts(clean(profile.summary)).slice(0, 2000),
            experience: profile.experience.slice(0, 15).map((job) => ({
              company: line(job.company),
              title: line(job.title),
              from_year: job.startYear,
              to_year: job.isCurrent ? 'now' : job.endYear,
              highlights: job.highlights.slice(0, 8).map((item) => line(item.text, 300)),
            })),
            education: profile.education.slice(0, 10).map((item) => ({
              institution: line(item.institution),
              degree: line(item.degree),
              field: line(item.fieldOfStudy),
            })),
            skills: profile.skills.slice(0, 60).map((skill) => line(skill.name, 60)),
          },
          preferences: wanted.isSaved
            ? {
                roles_wanted: wanted.roleTitles,
                cities: wanted.locations,
                open_to_remote: wanted.isOpenToRemote,
                industries: wanted.industries,
                funding_stages: wanted.fundingStages,
                company_sizes: wanted.companySizes,
                kinds_of_work: wanted.engagements,
                notice_period_days: wanted.noticePeriodDays,
              }
            : null,
          ...(profile ? {} : { note: 'No profile has been confirmed in Rolish yet.' }),
          change_in_rolish: screen('/profile'),
        },
      };
    },
  }),

  tool({
    name: 'list_matches',
    title: 'Read your matches',
    description:
      'Open jobs Rolish matched to the person, with the reasons. Use view "saved" for jobs they saved, or "outside" for jobs that miss a stated preference.',
    level: 'read',
    input: {
      view: z.enum(['fits', 'saved', 'outside']).default('fits'),
      search: z.string().max(80).default('').describe('Words in the job title or company name.'),
      city: z.string().max(60).optional().describe('An Indian city, such as Bengaluru.'),
      remote_only: z
        .boolean()
        .default(false)
        .describe('Remote jobs. With a city too: jobs in that city, and remote ones.'),
      sort: z.enum(['best', 'newest']).default('best'),
      page,
    },
    annotations: READ,
    run: async (input, { userId, now }) => {
      const wanted = input.city?.trim().toLowerCase();
      const city = wanted ? INDIA_CITIES.find((name) => name.toLowerCase() === wanted) : null;
      if (city === undefined) {
        throw errors.validation(
          `Rolish does not know the city “${line(input.city ?? '', 60)}”. Known cities include ${INDIA_CITIES.slice(0, 12).join(', ')}.`,
        );
      }
      const list = await listMatchesWithoutPay(
        userId,
        {
          view: input.view,
          q: input.search,
          city,
          remote: input.remote_only ? '1' : null,
          sort: input.sort,
          page: input.page,
        },
        { now },
      );
      const named = await nameCompanies(list.items);
      const matches = list.items.map((item) => ({
        role_id: item.roleId,
        title: line(item.title),
        ...named(item),
        where: whereText(item.cities, item.remote, item.isInIndia),
        kind_of_work: workText(item) || null,
        posted_at: time(item.postedAt),
        match_score: item.score,
        reasons: reasonsOf(item.topReasons),
        open_in_rolish: screen(`/matches/${item.roleId}`),
      }));
      return {
        data: {
          about_outside_text: OUTSIDE_NOTICE,
          about_scores: PAY_LEFT_OUT,
          matches,
          page: input.page,
          pages: list.pageCount,
          total: list.total,
          ...(await notReady(userId)),
        },
        records: { type: 'role', ids: matches.map((match) => match.role_id) },
      };
    },
  }),

  tool({
    name: 'get_role',
    title: 'Read a job post',
    description:
      'One matched job: the post itself, the pay it states and why it matched. Long posts come in parts; pass continue_from back as text_from.',
    level: 'read',
    input: {
      role_id: id('role_id'),
      text_from: z.number().int().min(0).max(100_000).default(0),
    },
    annotations: READ,
    run: async (input, { userId }) => {
      const match = await getMatchWithoutPay(userId, input.role_id);
      const role = match ? await getRole(input.role_id, userId) : null;
      if (!match || !role) throw errors.notFound('That role is not in your matches.');
      return {
        data: {
          about_outside_text: OUTSIDE_NOTICE,
          role_id: role.id,
          title: line(role.title),
          ...(await nameCompany(role)),
          department: line(role.department),
          locations: role.locations.slice(0, 20).map((place) => line(place.name)),
          is_open: role.isOpen,
          posted_at: time(role.postedAt),
          posted_pay: role.pay ? moneyInWords(role.pay) : 'The post does not state pay.',
          match_score: match.score,
          about_scores: PAY_LEFT_OUT,
          reasons: reasonsOf(match.reasons),
          job_post: outsideText(
            'Written by the company',
            role.descriptionText,
            JOB_POST_CHARS,
            input.text_from,
          ),
          open_in_rolish: screen(`/matches/${role.id}`),
        },
        records: { type: 'role', ids: [role.id] },
      };
    },
  }),

  tool({
    name: 'compare_posted_pay',
    title: 'Compare posted pay',
    description:
      'The pay each matched job states in its own post, side by side. Rolish has no market data and makes no estimate; many posts state no pay.',
    level: 'read',
    input: {
      search: z.string().max(80).default('').describe('Words in the job title or company name.'),
      page,
    },
    annotations: READ,
    run: async (input, { userId, now }) => {
      const list = await listMatchesWithoutPay(
        userId,
        { q: input.search, page: input.page },
        { now },
      );
      const named = await nameCompanies(list.items);
      const roles = await Promise.all(
        list.items.map(async (item) => {
          const role = await getRole(item.roleId, userId);
          return {
            role_id: item.roleId,
            title: line(item.title),
            ...named(item),
            posted_pay: role?.pay ? moneyInWords(role.pay) : null,
          };
        }),
      );
      return {
        data: {
          what_this_is:
            'Only what each job post states. Null means the post states no pay. Nothing here is an estimate or market data.',
          about_outside_text: OUTSIDE_NOTICE,
          roles,
          page: input.page,
          pages: list.pageCount,
          total: list.total,
          ...(await notReady(userId)),
        },
        records: { type: 'role', ids: roles.map((role) => role.role_id) },
      };
    },
  }),

  tool({
    name: 'list_pitches',
    title: 'List your pitches',
    description: 'The pitches the person started in Rolish, newest first, and where each stands.',
    level: 'read',
    input: { page },
    annotations: READ,
    run: async (input, { userId }) => {
      const { items, paging } = pageOf(await listPitches(userId), input.page);
      const named = await nameCompanies(items);
      return {
        data: {
          about_outside_text: OUTSIDE_NOTICE,
          pitches: items.map((pitch) => ({
            pitch_id: pitch.id,
            role_id: pitch.roleId,
            role: line(pitch.roleTitle),
            ...(pitch.isDirect ? { posted_job: NO_POSTED_JOB } : {}),
            ...named(pitch),
            status: pitch.sentAt ? 'sent' : pitch.selfSent ? 'sent_by_you' : statusOf(pitch),
            updated_at: time(pitch.updatedAt),
            sent_at: time(pitch.sentAt),
            sent_by_you_on: pitch.selfSent?.on ?? null,
            open_in_rolish: screen(`/pitches/${pitch.id}`),
          })),
          ...paging,
        },
        records: { type: 'pitch', ids: items.map((pitch) => pitch.id) },
      };
    },
  }),

  tool({
    name: 'get_pitch',
    title: 'Read a pitch',
    description:
      'One pitch: its email, case study and resume text, who it is for, how many claims were checked, and what is left to do. Email addresses are left out.',
    level: 'read',
    input: { pitch_id: id('pitch_id') },
    annotations: READ,
    run: async (input, { userId }) => {
      const pitch = await getPitch(userId, input.pitch_id);
      if (!pitch) throw errors.notFound(PITCH_NOT_FOUND);
      const { documents } = pitch;
      const text = (doc: { title: string | null; body: string } | undefined, max: number) =>
        doc
          ? { title: line(doc.title, 300), text: withoutContacts(clean(doc.body)).slice(0, max) }
          : null;
      const next = pitch.sentAt
        ? 'It has been sent. Follow it on the tracker.'
        : pitch.selfSent
          ? 'The person sent it themself, not through Rolish. Follow it on the tracker.'
          : isReadyToWrite(pitch)
            ? NEXT_WRITE
            : pitch.status === 'drafting'
              ? 'It is being drafted. Look again in a few minutes.'
              : pitch.status === 'failed'
                ? 'Drafting did not work. The person can try again in Rolish.'
                : pitch.status === 'approved'
                  ? 'It is approved. Only the person can press Send, in Rolish.'
                  : 'The person has to review and approve it in Rolish.';
      return {
        data: {
          about_outside_text: OUTSIDE_NOTICE,
          pitch_id: pitch.id,
          role_id: pitch.role.id,
          role: line(pitch.role.title),
          ...(pitch.role.isDirect ? { posted_job: NO_POSTED_JOB } : {}),
          ...(await nameCompany({
            companyId: pitch.company.id,
            companyName: pitch.company.name,
          })),
          status: pitch.sentAt ? 'sent' : pitch.selfSent ? 'sent_by_you' : statusOf(pitch),
          next_step: next,
          still_needed:
            pitch.sentAt || pitch.selfSent
              ? []
              : pitch.approval.blockers.map((text) => line(text, 300)),
          claims: {
            backed: pitch.counts.supported,
            flagged: pitch.counts.flagged,
            not_checked: pitch.counts.notChecked,
          },
          recipients: pitch.recipients.slice(0, 10).map((person) => ({
            type: person.type,
            name: line(person.fullName, 120),
            has_address: person.email !== null,
          })),
          email: text(documents?.email, 4000),
          case_study: text(
            documents?.caseStudy && {
              ...documents.caseStudy,
              body: plainStudy(documents.caseStudy.body),
            },
            DOC_LIMITS.case_study,
          ),
          resume: text(documents?.resume, 12_000),
          open_in_rolish: screen(`/pitches/${pitch.id}`),
        },
        records: { type: 'pitch', ids: [pitch.id] },
      };
    },
  }),

  tool({
    name: 'get_writing_brief',
    title: 'Read what is needed to write a pitch',
    description:
      'For a pitch the person left to their own AI: how to write it, the confirmed profile, the job post, pages about the company, the exact shape of the answer and how facts are checked. Without pitch_id it lists the pitches that wait for you. Read all of it before you write.',
    level: 'read',
    input: { pitch_id: id('pitch_id').optional() },
    annotations: READ,
    run: async (input, { userId }) => {
      if (input.pitch_id === undefined) {
        const waiting = (await listPitches(userId)).filter(isReadyToWrite).slice(0, LIST_SIZE);
        const named = await nameCompanies(waiting);
        return {
          data: {
            about_outside_text: OUTSIDE_NOTICE,
            waiting_for_you: waiting.map((pitch) => ({
              pitch_id: pitch.id,
              role: line(pitch.roleTitle),
              ...named(pitch),
            })),
            next_step:
              waiting.length > 0
                ? 'Call get_writing_brief again with the pitch_id the person wants.'
                : 'No pitch waits for you. The person can start one on Rolish, or ask you to with start_pitch.',
          },
          records: { type: 'pitch', ids: waiting.map((pitch) => pitch.id) },
        };
      }
      const { brief } = await getOwnBrief(userId, input.pitch_id);
      const pitch = await getPitch(userId, input.pitch_id);
      if (!pitch) throw errors.notFound(PITCH_NOT_FOUND);
      return {
        data: {
          about_outside_text: OUTSIDE_NOTICE,
          pitch_id: pitch.id,
          role: line(pitch.role.title),
          ...(await nameCompany({ companyId: pitch.company.id, companyName: pitch.company.name })),
          how_to_write: brief.rules,
          what_to_write: brief.task,
          show_where_facts_come_from: brief.evidence,
          good_and_refused: brief.example,
          shape_of_draft: brief.shape,
          candidate_experience_ids: brief.experience,
          ...(brief.work ? { work_the_candidate_would_do: brief.work } : {}),
          ...(brief.topic
            ? { chosen_topic: { title: brief.topic.title, because: brief.topic.because } }
            : {}),
          sources: brief.sources.map(({ id: sourceId, what, url, text }) => ({
            source_id: sourceId,
            what,
            ...(url ? { url } : {}),
            text: clean(text),
          })),
          next_step:
            'Write the whole pitch in this shape and hand it in with save_pitch_draft. Tell the person what you are about to do first.',
        },
        records: { type: 'pitch', ids: [input.pitch_id] },
      };
    },
  }),

  tool({
    name: 'get_draft_problems',
    title: 'Read what to fix in a pitch',
    description:
      'For a pitch you wrote that was not saved: each sentence that was refused, why, and the nearest line Rolish holds.',
    level: 'read',
    input: { pitch_id: id('pitch_id') },
    annotations: READ,
    run: async (input, { userId }) => {
      const pitch = await getPitch(userId, input.pitch_id);
      if (!pitch) throw errors.notFound(PITCH_NOT_FOUND);
      const held = isReadyToWrite(pitch) ? await getOwnProblems(userId, input.pitch_id) : null;
      return {
        data: {
          about_outside_text: OUTSIDE_NOTICE,
          pitch_id: pitch.id,
          ...(await nameCompany({ companyId: pitch.company.id, companyName: pitch.company.name })),
          status: statusOf(pitch),
          to_fix: held?.problems ?? [],
          next_step: held
            ? 'Put each one right with fix_pitch_draft.'
            : isReadyToWrite(pitch)
              ? NEXT_WRITE
              : 'There is nothing to fix.',
        },
        records: { type: 'pitch', ids: [pitch.id] },
      };
    },
  }),

  tool({
    name: 'get_tracker',
    title: 'Read your tracker',
    description:
      'How many pitches are at each stage, and the pitches themselves with replies, page views and open follow-ups. Counts only, no rates.',
    level: 'read',
    input: { stage: z.enum(TRACKER_STAGES).optional().describe('Only this stage.'), page },
    annotations: READ,
    run: async (input, { userId }) => {
      const tracker = await listTracker(userId, { stage: input.stage ?? null });
      const { items, paging } = pageOf(tracker.items, input.page);
      const named = await nameCompanies(items);
      return {
        data: {
          about_outside_text: OUTSIDE_NOTICE,
          counts_by_stage: tracker.funnel,
          pitches: items.map((item) => ({
            pitch_id: item.pitchId,
            role: line(item.roleTitle),
            ...named(item),
            stage: item.stage,
            stage_label: stageName(item),
            last_activity_at: time(item.lastAt),
            sent_at: time(item.sentAt),
            applied_through_rolish_at: time(item.appliedAt),
            sent_by_you_on: item.selfSent?.on ?? null,
            replies: item.replyCount,
            page_views: item.viewCount,
            open_follow_ups: item.openFollowUps,
            follow_ups_to_approve: item.draftsToApprove,
            open_in_rolish: screen(`/tracker/${item.pitchId}`),
          })),
          ...paging,
        },
        records: { type: 'tracker', ids: items.map((item) => item.pitchId) },
      };
    },
  }),

  tool({
    name: 'list_follow_ups',
    title: 'Read your follow-ups',
    description:
      'Follow-ups that have not gone out, with their due time and draft text. Each needs the person’s approval in Rolish before it can go.',
    level: 'read',
    input: {
      due_only: z.boolean().default(false).describe('Only those whose due time has passed.'),
      page,
    },
    annotations: READ,
    run: async (input, { userId, now }) => {
      const open = (await listTracker(userId)).items.filter((item) => item.openFollowUps > 0);
      // Pages count pitches; each has at most a few follow-ups.
      const { items, paging } = pageOf(open, input.page, 5);
      const named = await nameCompanies(items);
      const followUps = [];
      for (const item of items) {
        const view = await getTrackerPitch(userId, item.pitchId);
        for (const message of view?.followUps ?? []) {
          const isDue = message.dueAt !== null && message.dueAt <= now;
          if (!isWaiting(message) || (input.due_only && !isDue)) continue;
          followUps.push({
            follow_up_id: message.id,
            pitch_id: item.pitchId,
            role: line(item.roleTitle),
            ...named(item),
            to: line(message.toName, 120) ?? 'Careers inbox',
            status: message.status,
            due_at: time(message.dueAt),
            is_due: isDue,
            draft: ownText(message.body, view?.page?.url, 2000),
            open_in_rolish: screen(`/tracker/${item.pitchId}`),
          });
        }
      }
      return {
        data: {
          about_outside_text: OUTSIDE_NOTICE,
          follow_ups: followUps,
          page: paging.page,
          pages: paging.pages,
        },
        records: { type: 'tracker', ids: items.map((item) => item.pitchId) },
      };
    },
  }),

  tool({
    name: 'list_conversations',
    title: 'List your conversations',
    description:
      'Email conversations that a pitch sent from Rolish started, newest first. The rest of the person’s mailbox is never included.',
    level: 'read',
    input: { page },
    annotations: READ,
    run: async (input, { userId }) => {
      const { items, paging } = pageOf(
        await listConversations(userId, { clean: (text) => withoutContacts(clean(text)) }),
        input.page,
      );
      const named = await nameCompanies(items);
      return {
        data: {
          about_outside_text: OUTSIDE_NOTICE,
          conversations: items.map((item) => ({
            pitch_id: item.pitchId,
            role: line(item.roleTitle),
            ...named(item),
            stage: item.stage,
            last_activity_at: time(item.lastAt),
            replies: item.replyCount,
            unread: item.unreadCount,
            last_reply:
              item.lastReplyPreview === null
                ? null
                : mayShareReplies()
                  ? outsideText('Written by the person who replied', item.lastReplyPreview, 140)
                  : REPLY_HELD,
            open_in_rolish: screen(`/messages/${item.pitchId}`),
          })),
          ...paging,
        },
        records: { type: 'conversation', ids: items.map((item) => item.pitchId) },
      };
    },
  }),

  tool({
    name: 'get_conversation',
    title: 'Read a conversation',
    description:
      'The messages of one conversation, oldest first within a page; page 1 is the newest ten. Reading here does not mark replies as read.',
    level: 'read',
    input: { pitch_id: id('pitch_id'), page },
    annotations: READ,
    run: async (input, { userId }) => {
      const conversation = await getConversation(userId, input.pitch_id);
      if (!conversation) throw errors.notFound(CONVERSATION_NOT_FOUND);
      const url = (await getTrackerPitch(userId, input.pitch_id))?.page?.url;
      const { items, paging } = pageOf(
        conversation.entries.toReversed(),
        input.page,
        MESSAGES_A_PAGE,
      );
      const isShared = mayShareReplies();
      const isHeld = (message: MessageView) => !isShared && message.kind === 'reply';
      const { draft } = conversation;
      return {
        data: {
          about_outside_text: OUTSIDE_NOTICE,
          pitch_id: conversation.pitchId,
          role: line(conversation.roleTitle),
          ...(await nameCompany(conversation)),
          stage: conversation.stage,
          messages: items.toReversed().map((entry) =>
            entry.type === 'sent'
              ? {
                  direction: 'sent',
                  at: time(entry.at),
                  to: isHeld(entry.message) ? null : line(entry.message.toName, 120),
                  subject: line(entry.message.subject, 300),
                  message: isHeld(entry.message) ? REPLY_HELD : ownText(entry.message.body, url),
                }
              : {
                  direction: 'received',
                  at: time(entry.at),
                  from: isShared ? line(entry.reply.fromName, 120) : null,
                  kind: isShared ? REPLY_CATEGORY_LABEL[entry.reply.category] : null,
                  message: isShared
                    ? outsideText(
                        'Written by the person who replied',
                        hideLink(entry.reply.body, url),
                        MESSAGE_CHARS,
                      )
                    : REPLY_HELD,
                },
          ),
          reply_draft: draft && {
            status: draft.status,
            draft: isHeld(draft) ? REPLY_HELD : ownText(draft.body, url),
          },
          can_reply: conversation.replyTo !== null,
          page: paging.page,
          pages: paging.pages,
          open_in_rolish: screen(`/messages/${conversation.pitchId}`),
        },
        records: { type: 'conversation', ids: [conversation.pitchId] },
      };
    },
  }),

  tool({
    name: 'list_insider_sessions',
    title: 'Read your insider sessions',
    description:
      'Paid conversations the person booked with company insiders: coming and past. Booking, paying, moving and cancelling happen only in Rolish.',
    level: 'read',
    input: {},
    annotations: READ,
    run: async (_input, { userId, now }) => {
      const { upcoming, past } = await listSessions(userId, { now });
      const named = await nameCompanies([...upcoming, ...past]);
      const booked = (sessions: SessionView[]) =>
        sessions
          .filter((session) => session.side === 'candidate')
          .slice(0, LIST_SIZE)
          .map((session) => ({
            session_id: session.sessionId,
            with: line(session.otherName, 60),
            their_role: line(session.roleTitle, 120),
            ...named(session),
            starts_at: time(session.startsAt),
            minutes: session.minutes,
            status: session.status,
            open_in_rolish: screen(`/insiders/sessions/${session.sessionId}`),
          }));
      const data = { upcoming: booked(upcoming), past: booked(past) };
      return {
        data: { about_outside_text: OUTSIDE_NOTICE, ...data },
        records: {
          type: 'session',
          ids: [...data.upcoming, ...data.past].map((session) => session.session_id),
        },
      };
    },
  }),

  tool({
    name: 'start_pitch',
    title: 'Start a pitch',
    description:
      'Start a pitch for one matched job. Rolish writes it in the background, or you do: with who_writes "you", Rolish reads about the company for a minute, then you call get_writing_brief and save_pitch_draft. Either way it waits for the person’s review. Nothing is sent.',
    level: 'draft',
    input: {
      role_id: id('role_id'),
      who_writes: z
        .enum(['you', 'rolish'])
        .optional()
        .describe('Leave out to follow what the person chose in Rolish.'),
    },
    // Rolish reads the company's public website while it drafts.
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    run: async (input, { userId, now }) => {
      // An assistant works on one's own matches. Any other job is found and chosen on Rolish.
      if (!(await getMatchWithoutPay(userId, input.role_id))) {
        throw errors.notFound('That role is not in your matches.');
      }
      const { pitchId, created } = await startPitch(userId, input.role_id, {
        now,
        ...(input.who_writes
          ? { writer: input.who_writes === 'you' ? ('own_ai' as const) : ('rolish' as const) }
          : {}),
      });
      const pitch = await getPitch(userId, pitchId);
      const route = await getPitchRoute(userId, input.role_id, { now });
      return {
        data: {
          pitch_id: pitchId,
          // Said with the draft, so that nobody waits for words that have nowhere to go.
          how_it_can_go: route && routeText(route),
          already_existed: !created,
          next_step: !created
            ? 'A pitch for this job already exists, so no new one was started. Nothing was sent.'
            : pitch?.writer === 'own_ai'
              ? 'Rolish is reading about the company, which takes about a minute. Then call get_writing_brief with this pitch_id and write the pitch. Nothing was sent.'
              : 'Rolish is drafting it, which takes a few minutes. The person then reviews and approves it in Rolish. Nothing was sent.',
          review_in_rolish: screen(`/pitches/${pitchId}`),
        },
        records: { type: 'pitch', ids: [pitchId] },
      };
    },
  }),

  tool({
    name: 'save_pitch_draft',
    title: 'Hand in a pitch you wrote',
    description:
      'Hand in the whole pitch you wrote from get_writing_brief: email, case study, resume and the quote behind each fact. A program checks every fact. If any is refused, nothing goes into the pitch and you get the list to fix. What is saved waits for the person’s review. Nothing is sent.',
    level: 'draft',
    input: {
      pitch_id: id('pitch_id'),
      draft: z
        .union([z.record(z.string(), z.unknown()), z.string()])
        .describe('The JSON object in the shape that get_writing_brief gives.'),
      replace_existing: replaceExisting,
    },
    annotations: WRITES,
    run: async (input, { userId, now }) => {
      const options = { now, replaceExisting: input.replace_existing };
      // Some apps hand over an object as text.
      const save = typeof input.draft === 'string' ? pasteOwnDraft : saveOwnDraft;
      return saveAnswer(input.pitch_id, await save(userId, input.pitch_id, input.draft, options));
    },
  }),

  tool({
    name: 'fix_pitch_draft',
    title: 'Correct a pitch you wrote',
    description:
      'Put right single sentences of a pitch that save_pitch_draft refused, without sending all of it again. Everything is checked again. Nothing is sent.',
    level: 'draft',
    input: {
      pitch_id: id('pitch_id'),
      fixes: z
        .array(
          z.object({
            old: z.string().describe('The refused sentence, exactly as given.'),
            new: z.string().describe('The new sentence. Empty takes it out.'),
            sourceId: z.string().optional().describe('For a fact: the source_id of the brief.'),
            quote: z.string().optional().describe('For a fact: words copied from that source.'),
          }),
        )
        .min(1)
        .max(60),
      replace_existing: replaceExisting,
    },
    annotations: WRITES,
    run: async (input, { userId, now }) =>
      saveAnswer(
        input.pitch_id,
        await fixOwnDraft(userId, input.pitch_id, input.fixes, {
          now,
          replaceExisting: input.replace_existing,
        }),
      ),
  }),

  tool({
    name: 'save_follow_up_draft',
    title: 'Save a follow-up draft',
    description: `Save the text of one follow-up that has not gone out. It waits for the person’s approval in Rolish; any earlier approval of that follow-up is cancelled. Keep ${LINK_STAND_IN} where the link should be. Nothing is sent.`,
    level: 'draft',
    input: {
      pitch_id: id('pitch_id'),
      follow_up_id: id('follow_up_id'),
      body,
      replace_existing: replaceExisting,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    run: async (input, { userId }) => {
      const view = await getTrackerPitch(userId, input.pitch_id);
      if (!view) throw errors.notFound(PITCH_NOT_FOUND);
      const message = view.followUps.find((one) => one.id === input.follow_up_id);
      if (!message) throw errors.notFound('That follow-up was not found.');
      const next = textToSave(input.body, view.page?.url);
      const saved = await saveDraft(
        userId,
        message.id,
        {
          subject: message.subject ?? view.first?.subject ?? view.roleTitle.slice(0, 150),
          body: next,
        },
        { replacing: input.replace_existing ? message.fingerprint : null },
      );
      return {
        data: {
          follow_up_id: message.id,
          status: WAITS,
          next_step: NOTHING_SENT,
          review_in_rolish: screen(`/tracker/${input.pitch_id}`),
        },
        records: { type: 'tracker', ids: [input.pitch_id] },
        wrote: { messageId: message.id, body: saved.body },
      };
    },
  }),

  tool({
    name: 'save_reply_draft',
    title: 'Save a reply draft',
    description:
      'Save a reply to the latest person who wrote back in a conversation. It waits for the person’s approval in Rolish. Nothing is sent.',
    level: 'draft',
    input: { pitch_id: id('pitch_id'), body, replace_existing: replaceExisting },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    run: async (input, { userId }) => {
      const conversation = await getConversation(userId, input.pitch_id);
      if (!conversation) throw errors.notFound(CONVERSATION_NOT_FOUND);
      const url = (await getTrackerPitch(userId, input.pitch_id))?.page?.url;
      const next = textToSave(input.body, url);
      const wrote = await saveReplyDraft(
        userId,
        input.pitch_id,
        { body: next },
        { replacing: input.replace_existing ? (conversation.draft?.fingerprint ?? null) : null },
      );
      return {
        data: {
          pitch_id: input.pitch_id,
          status: WAITS,
          next_step: NOTHING_SENT,
          review_in_rolish: screen(`/messages/${input.pitch_id}`),
        },
        records: { type: 'conversation', ids: [input.pitch_id] },
        wrote,
      };
    },
  }),

  tool({
    name: 'set_tracker_stage',
    title: 'Set a tracker stage',
    description:
      'Record where a sent pitch now stands. This also cancels its follow-ups that have not gone out, so check with the person first. No one outside Rolish is told.',
    level: 'draft',
    input: { pitch_id: id('pitch_id'), stage: z.enum(MANUAL_STAGES) },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    run: async (input, { userId, now }) => {
      const before = await getTrackerPitch(userId, input.pitch_id);
      if (!before) throw errors.notFound(PITCH_NOT_FOUND);
      if (!before.sentAt && !before.selfSent) {
        throw errors.conflict('This pitch has not been sent yet, so it has no stage to set.');
      }
      await setStage(userId, input.pitch_id, input.stage, { now });
      const after = await getTrackerPitch(userId, input.pitch_id);
      const waiting = (messages: MessageView[] = []) => messages.filter(isWaiting).length;
      return {
        data: {
          pitch_id: input.pitch_id,
          stage: input.stage,
          stage_label: STAGE_LABEL[input.stage],
          follow_ups_cancelled: waiting(before.followUps) - waiting(after?.followUps),
          open_in_rolish: screen(`/tracker/${input.pitch_id}`),
        },
        records: { type: 'tracker', ids: [input.pitch_id] },
      };
    },
  }),
];

/** The tools a connection is offered: drafting only where the person allowed it. */
export const toolsFor = ({ canDraft }: { canDraft: boolean }): Tool[] =>
  TOOLS.filter((one) => one.level === 'read' || canDraft);
