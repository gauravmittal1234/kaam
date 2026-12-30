import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { initialsFor } from '@/components/ui';
import { getCurrentUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { mayOfferDoor } from '@/modules/growth';
import { PitchDoor } from '@/modules/growth/components';
import { getPublicPage, recordPageView } from '@/modules/outreach';
import { formatDay } from '@/modules/pitch/format';
import { getPageSources, type PageSource } from '@/modules/pitch/page-sources';
import { sentencesOf } from '@/modules/pitch/text';
import { StudyDocument } from '@/modules/study/components';
import { parseStudy } from '@/modules/study/read';
import { sectionsOf, shapeOf, sizeOf, type Section } from './layout-of';
import { VoicePlayer } from './VoicePlayer';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';

/** Never listed, never archived, and its address is never handed to another site. */
export const metadata: Metadata = {
  title: 'Case study',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false },
  },
  referrer: 'no-referrer',
};

/**
 * A pitch's public page, for the busy person it was sent to: whose idea, the idea, how to
 * answer, then the case study as it was approved, whatever its length. With it, the voice intro
 * if it was approved with the pitch, and where each fact about the company was read. No pay, no
 * phone number, no recipients, no contact details.
 * A page that is off, unpublished or unknown is simply not found.
 */
export default async function PublicPitchPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = await getPublicPage(token);
  if (!page) notFound();

  // Count the visit: a time and nothing else. The browser's name is looked at only to
  // leave out link previews, and the signed-in owner is never counted.
  const viewer = await getCurrentUser();
  await recordPageView(token, {
    userAgent: (await headers()).get('user-agent'),
    viewerUserId: viewer?.id ?? null,
  });

  const { appName, waitlist, invitedEmails } = getConfig();
  const hasDoor = await mayOfferDoor(token, viewer);
  const title =
    page.caseStudyTitle ??
    (page.isDirect ? `An idea for ${page.companyName}` : `For the ${page.roleTitle} role`);
  const firstName = page.candidateName.trim().split(/\s+/)[0] ?? page.candidateName;
  const study = parseStudy(page.caseStudyBody);
  const sections = study ? [] : sectionsOf(page.caseStudyBody);
  const sources = await getPageSources(token);
  const notes = numbered(sources, sections);

  return (
    <main id="main" className={styles.page} data-shape={study ? 'study' : shapeOf(sections)}>
      <article>
        <header className={styles.top}>
          <div className={styles.in}>
            <div className={styles.by}>
              <span className={styles.face} aria-hidden="true">
                {initialsFor(page.candidateName)}
              </span>
              <p>
                <strong>{page.candidateName}</strong>
                {page.isDirect
                  ? `with an idea for ${page.companyName}`
                  : `for ${page.roleTitle} at ${page.companyName}`}
              </p>
              {page.hasVoiceIntro ? (
                <VoicePlayer src={`/p/${token}/voice`} name={firstName} />
              ) : null}
            </div>
            <h1 data-size={sizeOf(title)}>{title}</h1>
            <div className={styles.answer}>
              <p className={styles.reply}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M10 6l-6 6 6 6M4 12h9a7 7 0 017 7" />
                </svg>
                <span>
                  <strong>Want to talk?</strong> Reply to the message this link came in.
                </span>
              </p>
            </div>
          </div>
        </header>
        {/* Rendered as text, sentence by sentence. Never as markup. */}
        <div className={styles.body} data-testid="public-case-study">
          {study ? (
            <div className={styles.in}>
              <StudyDocument
                study={study}
                id="study"
                level={2}
                hasContents
                proofOf={(sentence) => {
                  const found = sources.filter((source) => source.sentence === sentence);
                  return found.length > 0
                    ? found.map((note, index) => <SourceNote key={index} note={note} />)
                    : null;
                }}
              />
            </div>
          ) : (
            <div className={styles.in} data-count={sections.length}>
              {sections.map((section, index) => (
                <SectionView key={index} section={section} notes={notes} />
              ))}
            </div>
          )}
        </div>
      </article>
      {hasDoor ? (
        <div className={styles.in}>
          <PitchDoor
            token={token}
            companyName={page.companyName}
            candidateName={page.candidateName}
            title={title}
            appName={appName}
            isPrivate={invitedEmails !== null}
            isSignedIn={viewer?.kind === 'hiring'}
          />
        </div>
      ) : null}
      <footer className={styles.foot}>
        <div className={styles.in}>
          <p className={styles.close}>
            If this is worth twenty minutes, reply to {firstName}.
            <span>Your reply to their message goes straight to them.</span>
          </p>
          <div className={styles.small}>
            <p>
              Shared privately through {appName} by {page.candidateName}. This page is not listed in
              search engines, and its author can take it down at any time.
            </p>
            {waitlist.siteOrigin ? (
              <a href={`${waitlist.siteOrigin}/hiring.html`} rel="noopener noreferrer">
                <i aria-hidden="true" />
                Hire from ideas like this
              </a>
            ) : null}
          </div>
        </div>
      </footer>
    </main>
  );
}

type Note = PageSource & { number: number };

/** The sources whose sentence is on the page, numbered in the order they are read. */
function numbered(sources: PageSource[], sections: Section[]): Note[] {
  return sections
    .flatMap((section) => section.paragraphs.flatMap(sentencesOf))
    .flatMap((sentence) => sources.filter((source) => source.sentence === sentence))
    .map((source, index) => ({ ...source, number: index + 1 }));
}

function SectionView({ section, notes }: { section: Section; notes: Note[] }) {
  const sentences = section.paragraphs.map(sentencesOf);
  const own = notes.filter((note) => sentences.flat().includes(note.sentence));
  return (
    <section className={styles.section}>
      {section.heading ? <h2>{section.heading}</h2> : null}
      <div className={styles.words}>
        {sentences.map((paragraph, index) => (
          <p key={index}>
            {paragraph.map((sentence, at) => (
              <span key={at}>
                {at > 0 ? ' ' : null}
                {sentence}
                {own
                  .filter((note) => note.sentence === sentence)
                  .map((note) => (
                    <a
                      key={note.number}
                      href={`#source-${note.number}`}
                      className={styles.ref}
                      aria-label={`Source ${note.number}`}
                    >
                      {note.number}
                    </a>
                  ))}
              </span>
            ))}
          </p>
        ))}
        {own.length > 0 ? (
          <ol className={styles.sources} aria-label="Where this was read">
            {own.map((note) => (
              <li key={note.number} id={`source-${note.number}`}>
                <b aria-hidden="true">{note.number}</b>
                <SourceNote note={note} />
              </li>
            ))}
          </ol>
        ) : null}
      </div>
    </section>
  );
}

function SourceNote({ note }: { note: PageSource }) {
  const name =
    note.kind === 'job_post' ? 'Your job post' : note.url ? new URL(note.url).host : 'Your website';
  return (
    <div className={styles.source}>
      <strong>
        {note.url ? (
          <a href={note.url} target="_blank" rel="noopener noreferrer nofollow">
            {name}
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
        ) : (
          name
        )}
      </strong>
      {/* The words themselves only when the sentence above does not already say them. */}
      {note.quote === note.sentence ? null : <q>{note.quote}</q>}
      {note.readAt ? <span>Read {formatDay(note.readAt)}</span> : null}
    </div>
  );
}
