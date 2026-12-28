import { z } from 'zod';
import { errors } from '@/lib/errors';
import { isDirectPitch } from '@/modules/pitch';
import { getVoiceIntro, readVoiceIntro } from '@/modules/profile';
import {
  findLivePage,
  insertEvent,
  inTransaction,
  lastEventAt,
  lockKey,
  lockOwnOutreach,
  updateOutreach,
} from './queries';
import { PAGE_VIEW_GAP_SECONDS, type PublicPitchPage } from './types';

/**
 * The public pitch page. Its address is a random token and nothing else. It shows the
 * case study as it was approved and, if it was approved with the pitch, the voice intro.
 * Views are counted with a time only: nothing about who looked is read into a variable,
 * let alone stored.
 */

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Programs that fetch a link without a person reading it, by the name they give. This
 * catches the honest ones (chat previews, search crawlers, command-line tools); a mail
 * scanner that pretends to be a browser is still counted, and the screen says so.
 */
const AUTOMATED =
  /bot\b|bot[/;) -]|crawl|spider|slurp|preview|proxy|scan|fetch|monitor|headless|facebookexternalhit|whatsapp|telegram|skype|slack|discord|embedly|curl|wget|python|java\/|okhttp|axios|node|go-http|libwww|httpclient|postman|lighthouse|pingdom|barracuda|proofpoint|mimecast|safelinks/i;
const BROWSER = /mozilla\/|opera\//i;

export function looksAutomated(userAgent: string | null | undefined): boolean {
  if (!userAgent || !BROWSER.test(userAgent)) return true;
  return AUTOMATED.test(userAgent);
}

export async function getPublicPage(token: string): Promise<PublicPitchPage | null> {
  if (!TOKEN.test(token)) return null;
  const page = await findLivePage(token);
  if (!page) return null;
  return {
    candidateName: page.pageCandidateName,
    roleTitle: page.pageRoleTitle,
    isDirect: await isDirectPitch(page.pitchId),
    companyName: page.pageCompanyName,
    caseStudyTitle: page.pageCaseStudyTitle,
    caseStudyBody: page.pageCaseStudyBody,
    // The recording approved with the pitch, and only while it is still the candidate's
    // live one: after a new recording or a delete there is nothing to play.
    hasVoiceIntro:
      page.voiceIntroId !== null && (await getVoiceIntro(page.userId))?.id === page.voiceIntroId,
  };
}

/**
 * Count one view. Returns whether it was counted. The browser's name is looked at here
 * to leave out automated fetches, and is not kept.
 */
export async function recordPageView(
  token: string,
  viewer: { userAgent: string | null | undefined; viewerUserId?: number | null; now?: Date },
): Promise<boolean> {
  if (!TOKEN.test(token) || looksAutomated(viewer.userAgent)) return false;
  const page = await findLivePage(token);
  if (!page || viewer.viewerUserId === page.userId) return false;
  const now = viewer.now ?? new Date();
  return inTransaction(async (tx) => {
    await lockKey(tx, `outreach-page:${page.pitchId}`);
    const last = await lastEventAt(tx, page.pitchId, 'link_viewed');
    if (last && now.getTime() - last.getTime() < PAGE_VIEW_GAP_SECONDS * 1000) return false;
    await insertEvent(tx, {
      pitchId: page.pitchId,
      userId: page.userId,
      kind: 'link_viewed',
      occurredAt: now,
    });
    return true;
  });
}

/** The voice intro of a live page that was approved with one. */
export async function readPageVoice(
  token: string,
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  if (!TOKEN.test(token)) return null;
  const page = await findLivePage(token);
  if (!page || page.voiceIntroId === null) return null;
  return readVoiceIntro(page.userId, page.voiceIntroId);
}

/** The candidate turns their pitch page off (it then answers "not found") or back on. */
export async function setPageEnabled(
  userId: number,
  pitchId: number,
  isEnabled: boolean,
): Promise<void> {
  await inTransaction(async (tx) => {
    const outreach = await lockOwnOutreach(tx, userId, pitchId);
    if (!outreach?.pagePublishedAt) throw errors.notFound('That pitch was not found.');
    if (outreach.isPageEnabled === isEnabled) return;
    await updateOutreach(tx, pitchId, { isPageEnabled: isEnabled });
    await insertEvent(tx, {
      pitchId,
      userId,
      kind: isEnabled ? 'page_turned_on' : 'page_turned_off',
    });
  });
}

export const CHANNELS = ['linkedin', 'whatsapp'] as const;
export type Channel = (typeof CHANNELS)[number];

/**
 * The candidate opened LinkedIn or WhatsApp from a pitch. That they clicked is all that
 * is recorded: Rolish does not log in to, read or send on either, and no phone number or
 * profile address reaches the server.
 */
export async function recordChannelOpened(
  userId: number,
  pitchId: number,
  channel: Channel,
): Promise<void> {
  const parsed = z.enum(CHANNELS).safeParse(channel);
  if (!parsed.success) throw errors.validation('Choose LinkedIn or WhatsApp.');
  await inTransaction(async (tx) => {
    const outreach = await lockOwnOutreach(tx, userId, pitchId);
    if (!outreach?.pagePublishedAt) throw errors.notFound('That pitch was not found.');
    await insertEvent(tx, {
      pitchId,
      userId,
      kind: parsed.data === 'linkedin' ? 'opened_linkedin' : 'opened_whatsapp',
    });
  });
}

/** The short message for LinkedIn or WhatsApp: who, what for, and the page link. */
export function channelMessage(
  page: { pageCandidateName: string; pageRoleTitle: string; pageCompanyName: string },
  url: string,
  isDirect: boolean,
): string {
  const role = page.pageRoleTitle.slice(0, 80);
  const company = page.pageCompanyName.slice(0, 60);
  const about = isDirect ? `with an idea for ${company}` : `for the ${role} role at ${company}`;
  return `Hi, I'm ${page.pageCandidateName.slice(0, 60)}. I wrote a short case study ${about}: ${url}`;
}
