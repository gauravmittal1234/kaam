import { createHash, randomBytes, randomInt } from 'node:crypto';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { isAccountOpen } from '@/modules/account-deletion';
import { getPorts } from '@/ports/registry';
import { addressFromName, addressProblem } from './address';
import { buildResume } from './build';
import { fileNameFor } from './files';
import { layoutOf, thisMonth } from './layout';
import { layoutPdf } from './pdf';
import {
  canBeReached,
  hasNothingYet,
  isBarePage,
  NOBODY_CAN_REACH,
  ONLY_A_NAME,
  publicDocument,
  publicSettings,
} from './public-copy';
import { companyLogosByName } from '@/modules/companies';
import { copyForPage, removeFiles } from './pictures';
import {
  countAddresses,
  DOWN,
  ensurePage,
  findAddress,
  loadOwnPage,
  loadPhotoKey,
  loadPictureKeys,
  loadPublicPage,
  lockPerson,
  updatePage,
  useAddress,
} from './queries';
import { getResumeSettings, getResumeSource } from './settings';
import {
  NO_CONTACT,
  NO_SPECIAL,
  publicContentSchema,
  publishSchema,
  type PageContact,
  type ResumeDocument,
  type ResumeLook,
  type ResumeSettings,
  type ResumeSource,
  type WebPageState,
} from './types';
import { OWN_PICTURES, pictureArt, pictureIdSchema, picturesIn } from './showcase';
import { photoId } from './web-photo';
import { companyKey, readDocument, type WebArt } from './web-resume/read';
import { formerLooks, lookFromAccent, type WebLook } from './web-resume/designs';

/**
 * The resume a person chooses to put on the web. What is public is a copy made when they press
 * Publish: the profile can change afterwards and the page does not, until they say so.
 */

/** Addresses one person may hold, those they gave up included. */
export const MAX_ADDRESSES = 8;
const TAKEN = 'That address is taken. Choose another.';

export interface PublicCopy {
  /** The page itself, in one order whatever the format of the file is. */
  page: ResumeDocument;
  /** What the file says, in words: part of whether the page is up to date. */
  file: ResumeDocument;
  /** What the PDF behind the download button is drawn from: only what may be public. */
  open: ResumeSettings;
  look: ResumeLook;
  /** The design of the page. Null when none was chosen: the calm one stands in. */
  web: WebLook | null;
  /** What only some types of resume ask for. Null when nothing of it was filled in. */
  special: ResumeSettings['special'] | null;
  hash: string;
}

export function publicCopyOf(
  source: ResumeSource,
  settings: ResumeSettings,
  chosen: PageContact,
): PublicCopy {
  const open = publicSettings(settings, chosen, source.location);
  const page = publicDocument(source, settings, chosen);
  const file = buildResume(source, open);
  const look = { format: settings.format, accent: settings.accent };
  const isSpecial = JSON.stringify(open.special) !== JSON.stringify(NO_SPECIAL);
  return {
    page,
    file,
    open,
    look,
    web: settings.web,
    special: isSpecial ? open.special : null,
    hash: hashOf(page, file, look, settings.web, isSpecial ? open.special : null),
  };
}

/** With nothing chosen that is newer, as it always was: no page from before looks out of date. */
const hashOf = (
  ...[page, file, look, web, special]: [...unknown[], object | null, object | null]
) =>
  createHash('sha256')
    .update(
      JSON.stringify([page, file, look, ...(web ? [web] : []), ...(special ? [special] : [])]),
    )
    .digest('hex');

/**
 * Whether the page is still what would be published now. One that went up in a design we replaced
 * wears the new one already, so that alone does not ask its owner to do anything.
 */
function isAsPublished(
  { page, file, look, web, special, hash }: PublicCopy,
  stored: string | null,
) {
  // Only one of the replaced designs told stories: a page in any other was made without them.
  const { stories: _, ...before } = page;
  return (
    hash === stored ||
    (web !== null &&
      formerLooks(web).some((old) =>
        [page, before].some((made) => hashOf(made, file, look, old, special) === stored),
      ))
  );
}

export const pageAddressUrl = (address: string) => `${getConfig().appUrl}/r/${address}`;

/** Where a person's page stands, for its owner. */
export async function getWebPage(userId: number): Promise<WebPageState> {
  const [own, source, settings, photo] = await Promise.all([
    loadOwnPage(userId),
    getResumeSource(userId),
    getResumeSettings(userId),
    loadPhotoKey(userId, 'webPhotoKey'),
  ]);
  if (!own) {
    return {
      address: null,
      isLive: false,
      publishedAt: null,
      contact: NO_CONTACT,
      isListed: false,
      hasChanged: false,
      blocked: null,
    };
  }
  const { page, address } = own;
  const contact = {
    email: page.showsEmail,
    phone: page.showsPhone,
    city: page.showsCity,
    links: page.showsLinks,
  };
  const isLive = page.publishedAt !== null;
  return {
    address,
    isLive,
    publishedAt: page.publishedAt,
    contact,
    isListed: page.isListed,
    hasChanged:
      isLive &&
      source !== null &&
      (photoId(settings.page.photo ? photo : null) !== photoId(page.photoKey) ||
        !isAsPublished(publicCopyOf(source, settings, contact), page.contentHash)),
    blocked:
      page.blockedAt && page.blockedReason
        ? { at: page.blockedAt, reason: page.blockedReason }
        : null,
  };
}

/** A free address made from the person's name, to start from. */
export async function suggestAddress(name: string): Promise<string> {
  const base = addressFromName(name);
  const db = getDb();
  if (base && !(await findAddress(db, base))) return base;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const next = `${base || 'cv'}-${randomInt(1000, 10_000)}`;
    if (!(await findAddress(db, next))) return next;
  }
  return '';
}

async function removeFile(key: string | null): Promise<void> {
  if (!key) return;
  try {
    await getPorts().storage.remove(key);
  } catch (error) {
    // Nothing points at it any more, so it can no longer be reached.
    getLogger().warn('resume_page.file_not_removed', { err: error });
  }
}

const isTaken = (error: unknown): boolean => {
  for (let at = error; at instanceof Error; at = at.cause) {
    if ((at as { code?: string }).code === '23505') return true;
  }
  return false;
};

/** Publish, or bring a page that is up to date. The only way anything becomes public. */
export async function publishWebPage(userId: number, input: unknown): Promise<{ url: string }> {
  const parsed = publishSchema.safeParse(input);
  if (!parsed.success) throw errors.validation('Check the form and try again.');
  const { address, contact, isListed, isUnreachable, isBare } = parsed.data;
  const shows = (Object.keys(contact) as (keyof PageContact)[]).filter((line) => contact[line]);
  const problem = addressProblem(address);
  if (problem) throw errors.validation(problem);

  const source = await getResumeSource(userId);
  if (!source) throw errors.conflict('Add your resume first.');
  const settings = await getResumeSettings(userId);
  const copy = publicCopyOf(source, settings, contact);
  if (isBarePage(copy.page)) {
    // Nothing hidden, so there is nothing yet: up it goes only when they said so.
    if (!hasNothingYet(source, settings, contact))
      throw errors.conflict('Every part of your resume is hidden, so there is nothing to publish.');
    if (!isBare) throw errors.validation(ONLY_A_NAME);
  }
  // Nothing is shown that was not ticked, so this is asked and never assumed.
  if (!isUnreachable && !canBeReached(copy.page)) throw errors.validation(NOBODY_CAN_REACH);
  // The file is made and kept first: a page is never up with a download that does not work.
  const fileKey = `resume-pages/${userId}/${randomBytes(16).toString('hex')}.pdf`;
  const { storage } = getPorts();
  await storage.put(
    fileKey,
    await layoutPdf(layoutOf(source, copy.open, { now: thisMonth() }), copy.look),
    {
      contentType: 'application/pdf',
    },
  );
  // The page has a photo of its own, copied now: what is changed later is not public by itself.
  const chosenPhoto = settings.page.photo ? await loadPhotoKey(userId, 'webPhotoKey') : null;
  const picture = chosenPhoto ? await storage.get(chosenPhoto) : null;
  const photoKey = picture
    ? `resume-pages/${userId}/${randomBytes(8).toString('hex')}-${photoId(chosenPhoto)}.jpg`
    : null;
  if (picture && photoKey) await storage.put(photoKey, picture, { contentType: 'image/jpeg' });
  let copies: Awaited<ReturnType<typeof copyForPage>> = [];
  let replaced: (string | null)[];
  try {
    copies = await copyForPage(userId, picturesIn(copy.page.showcase));
    replaced = await getDb().transaction(async (tx) => {
      await lockPerson(tx, userId);
      // An account that closes meanwhile is erased by a worker that will not come back for this.
      if (!(await isAccountOpen(userId))) throw errors.unauthenticated();
      const page = await ensurePage(tx, userId);
      if (page.blockedAt) {
        throw errors.conflict('Rolish took this page down, so it cannot be published for now.');
      }
      const known = await findAddress(tx, address);
      if (known && known.pageId !== page.id) throw errors.conflict(TAKEN);
      const isNewAddress = !known || known.retiredAt !== null;
      if (!known && (await countAddresses(tx, page.id)) >= MAX_ADDRESSES) {
        throw errors.rateLimited(
          'You have changed your address as often as you can. Choose one you have used before.',
        );
      }
      // Taken away or changed while this was being made: the page goes up without it.
      const isSame = (await loadPhotoKey(userId, 'webPhotoKey', tx)) === chosenPhoto;
      const kept = await loadPictureKeys(userId, tx);
      const pictures = copies.filter(({ from }) => kept.includes(from));
      if (isNewAddress) await useAddress(tx, page.id, address, known);
      await updatePage(tx, page.id, {
        publishedAt: new Date(),
        content: { document: copy.page, accent: copy.look.accent, web: copy.web },
        contentHash: copy.hash,
        fileKey,
        photoKey: isSame ? photoKey : null,
        pictureKeys: pictures.map(({ key }) => key),
        showsEmail: contact.email,
        showsPhone: contact.phone,
        showsCity: contact.city,
        showsLinks: contact.links,
        isListed,
      });
      await recordAudit(
        {
          actorUserId: userId,
          action: page.publishedAt ? 'resume_page.updated' : 'resume_page.published',
          subjectType: 'resume_page',
          subjectId: page.id,
          detail: { isListed, isNewAddress, shows },
        },
        tx,
      );
      return [
        page.fileKey,
        page.photoKey,
        ...page.pictureKeys,
        isSame ? null : photoKey,
        ...copies.filter((one) => !pictures.includes(one)).map(({ key }) => key),
      ];
    });
  } catch (error) {
    await removeFile(fileKey);
    await removeFile(photoKey);
    await removeFiles(copies.map(({ key }) => key));
    throw isTaken(error) ? errors.conflict(TAKEN) : error;
  }
  for (const key of replaced) await removeFile(key);
  return { url: pageAddressUrl(address) };
}

/** Take the page down: the copy and its file are deleted, the address is kept for next time. */
export async function takeDownWebPage(userId: number): Promise<void> {
  const files = await getDb().transaction(async (tx) => {
    await lockPerson(tx, userId);
    const own = await loadOwnPage(userId, tx);
    if (!own?.page.publishedAt) return [];
    await updatePage(tx, own.page.id, DOWN);
    await recordAudit(
      {
        actorUserId: userId,
        action: 'resume_page.taken_down',
        subjectType: 'resume_page',
        subjectId: own.page.id,
      },
      tx,
    );
    return [own.page.fileKey, own.page.photoKey, ...own.page.pictureKeys];
  });
  for (const key of files) await removeFile(key);
}

export interface PublicResume {
  document: ResumeDocument;
  look: WebLook;
  /** Search engines may list it. Never while Rolish itself is private. */
  isListed: boolean;
  art: WebArt;
}

/** The logos we hold for the companies in a resume, looked up when it is shown and never stored. */
const logosOf = (document: ResumeDocument) =>
  companyLogosByName(
    (readDocument(document).jobs?.items ?? []).flatMap((job) =>
      job.company ? [companyKey(job.company)] : [],
    ),
  );

const idsOf = (keys: readonly string[]) => keys.flatMap((key) => photoId(key) ?? []);

/** What the owner's own screens draw their page with. The photo is given whether it is on or not. */
export async function getWebArt(userId: number, document: ResumeDocument): Promise<WebArt> {
  const [key, pictures, logos] = await Promise.all([
    loadPhotoKey(userId, 'webPhotoKey'),
    loadPictureKeys(userId),
    logosOf(document),
  ]);
  return {
    photo: key ? `/api/resume/photo/web?v=${photoId(key)}` : null,
    logos,
    pictures: pictureArt(idsOf(pictures), OWN_PICTURES),
  };
}

/** What anybody sees at an address. Null for every reason there may be nothing: they look alike. */
export async function getPublicResume(address: string): Promise<PublicResume | null> {
  if (addressProblem(address) !== null) return null;
  const page = await loadPublicPage(address);
  if (!page) return null;
  const stored = publicContentSchema.safeParse(page.content);
  if (!stored.success) {
    getLogger().error('resume_page.unreadable', { pageId: page.id });
    return null;
  }
  const { document, accent, web } = stored.data;
  return {
    document,
    look: web ?? lookFromAccent(accent),
    isListed: page.isListed && getConfig().invitedEmails === null,
    art: {
      photo: page.photoKey ? `/r/${address}/photo?v=${photoId(page.photoKey)}` : null,
      logos: await logosOf(document),
      pictures: pictureArt(idsOf(page.pictureKeys), `/r/${address}/pictures/`),
    },
  };
}

/** The PDF behind a public page's download button. */
export async function getPublicResumeFile(
  address: string,
): Promise<{ bytes: Uint8Array; name: string } | null> {
  if (addressProblem(address) !== null) return null;
  const page = await loadPublicPage(address);
  const stored = publicContentSchema.safeParse(page?.content);
  if (!page?.fileKey || !stored.success) return null;
  const bytes = await getPorts().storage.get(page.fileKey);
  return bytes ? { bytes, name: fileNameFor(stored.data.document.name, 'Resume', 'pdf') } : null;
}

/** The photo on a public page. */
export async function getPublicResumePhoto(address: string): Promise<Uint8Array | null> {
  if (addressProblem(address) !== null) return null;
  const page = await loadPublicPage(address);
  return page?.photoKey ? await getPorts().storage.get(page.photoKey) : null;
}

/** One picture in a story on a public page. */
export async function getPublicResumePicture(
  address: string,
  id: string,
): Promise<Uint8Array | null> {
  if (addressProblem(address) !== null || !pictureIdSchema.safeParse(id).success) return null;
  const page = await loadPublicPage(address);
  const key = page?.pictureKeys.find((each) => photoId(each) === id);
  return key ? await getPorts().storage.get(key) : null;
}
