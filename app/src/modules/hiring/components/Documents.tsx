'use client';

import { useId, useRef, useState, type KeyboardEvent } from 'react';
import type { ApplicationDetail } from '../applications';
import { StudyDocument } from '@/modules/study/components';
import { parseStudy } from '@/modules/study/read';
import { blocksOf } from '../sent-text';
import { Clamp } from './Clamp';
import styles from './company.module.css';
import resumeStyles from './resume.module.css';
import { ResumeDownload, ResumePaper } from './ResumePaper';

interface SentDocument {
  key: string;
  label: string;
  /** The subject or title the candidate gave it. */
  title: string | null;
  /** The page says the title elsewhere: here it is for a screen reader only. */
  isTitleSaid?: boolean;
  body: string;
  kind: 'letter' | 'report' | 'resume';
}

/** More than a phone screen of text. */
const LONG = 450;

type Sent = Pick<
  ApplicationDetail,
  'caseStudyTitle' | 'caseStudyBody' | 'emailSubject' | 'emailBody' | 'resumeBody'
>;

/** Everything they sent, in the order it is read. */
const documentsOf = (sent: Sent): SentDocument[] => [
  {
    key: 'case',
    label: 'Case study',
    title: sent.caseStudyTitle,
    body: sent.caseStudyBody,
    kind: 'report',
    // The page already leads with it.
    isTitleSaid: true,
  },
  {
    key: 'email',
    label: 'Pitch email',
    title: sent.emailSubject,
    body: sent.emailBody,
    kind: 'letter',
  },
  { key: 'resume', label: 'Resume', title: null, body: sent.resumeBody, kind: 'resume' },
];

/** Text a person wrote, laid out for reading. Rendered as text, never as markup. */
function Paper({ title, isTitleSaid, body, kind }: Omit<SentDocument, 'key' | 'label'>) {
  const id = useId();
  const study = kind === 'report' ? parseStudy(body) : null;
  if (study)
    return (
      <div className={styles.study} data-page>
        {title ? <h3 className="visually-hidden">{title}</h3> : null}
        <StudyDocument study={study} id={id} hasContents />
      </div>
    );
  return (
    <div className={styles.paper} data-page>
      {title ? (
        <h3 className={isTitleSaid ? 'visually-hidden' : styles.paperTitle}>{title}</h3>
      ) : null}
      {blocksOf(body, kind).map((block, index) =>
        block.kind === 'heading' ? (
          <h4 key={index}>{block.text}</h4>
        ) : block.kind === 'list' ? (
          <ul key={index}>
            {block.items.map((item, at) => (
              <li key={at}>{item}</li>
            ))}
          </ul>
        ) : (
          <p key={index}>{block.text}</p>
        ),
      )}
    </div>
  );
}

/** What the candidate sent, one document at a time. All of them are on the page. */
export function Documents({
  applicationId,
  sent,
}: {
  /** None for the sample: there is no file to download. */
  applicationId?: number;
  sent: Sent;
}) {
  const documents = documentsOf(sent);
  const id = useId();
  const [open, setOpen] = useState(documents[0]?.key);
  const list = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const at = documents.findIndex((item) => item.key === open);
    const next = {
      ArrowRight: (at + 1) % documents.length,
      ArrowLeft: (at + documents.length - 1) % documents.length,
      Home: 0,
      End: documents.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setOpen(documents[next]?.key);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };
  return (
    <>
      <div
        ref={list}
        className={styles.tabs}
        role="tablist"
        aria-label="Documents"
        onKeyDown={onKeyDown}
      >
        {documents.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            id={`${id}-tab-${item.key}`}
            aria-controls={`${id}-${item.key}`}
            aria-selected={item.key === open}
            tabIndex={item.key === open ? 0 : -1}
            onClick={() => setOpen(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {documents.map(({ key, label: _label, ...paper }) => (
        <div
          key={key}
          role="tabpanel"
          id={`${id}-${key}`}
          aria-labelledby={`${id}-tab-${key}`}
          hidden={key !== open}
        >
          {paper.kind === 'resume' ? (
            <div className={resumeStyles.desk} data-page>
              <div className={resumeStyles.bar}>
                <span>The resume they sent</span>
                {applicationId ? <ResumeDownload applicationId={applicationId} /> : null}
              </div>
              <Clamp isLong={paper.body.length > LONG}>
                <ResumePaper body={paper.body} />
              </Clamp>
            </div>
          ) : (
            <Clamp isLong={paper.body.length > LONG}>
              <Paper {...paper} />
            </Clamp>
          )}
        </div>
      ))}
    </>
  );
}
