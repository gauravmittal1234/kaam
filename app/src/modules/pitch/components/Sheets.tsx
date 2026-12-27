import { Fragment, type ReactNode } from 'react';
import { isHeadingLine, paragraphsOf, sentencesOf } from '../text';
import type { DocumentView, UnitView } from '../types';
import styles from './pitch.module.css';

/** The words of a pitch, laid out like the real thing. Always text, never markup. */

const plain = (text: string): UnitView => ({ text, state: 'plain', claimNumbers: [] });

/** Text with no checks to show, such as a preview, in the shape the sheets take. */
export const plainBlocks = (body: string): UnitView[][] =>
  paragraphsOf(body).map((paragraph) => sentencesOf(paragraph).map(plain));

export const plainTitle = plain;

export const titleUnit = (doc: DocumentView): UnitView => ({
  text: doc.title ?? '',
  state: doc.titleState,
  claimNumbers: doc.titleClaimNumbers,
});

const isHeading = (block: UnitView[]) => block.length === 1 && isHeadingLine(block[0]!.text);

function Units({ units }: { units: UnitView[] }) {
  return units.map((unit, index) => (
    <span key={index}>
      {index > 0 ? ' ' : null}
      <Unit unit={unit} />
    </span>
  ));
}

/**
 * One sentence, with what the check found. A backed one carries only a small number; the
 * others say so in words.
 */
export function Unit({ unit }: { unit: UnitView }) {
  if (unit.state === 'plain') return unit.text;
  if (unit.state === 'not_checked') {
    return (
      <span className={styles.notChecked} data-state="not_checked">
        {unit.text}
        <span className={styles.tag}>not checked</span>
      </span>
    );
  }
  const flagged = unit.state === 'flagged';
  return (
    <span className={flagged ? styles.flagged : styles.claim} data-state={unit.state}>
      {unit.text}
      <sup className={styles.marks}>
        {unit.claimNumbers.map((number, index) => (
          <Fragment key={number}>
            {/* So that claims 1 and 2 do not read as claim 12. */}
            {index > 0 ? ', ' : null}
            <a
              id={`mark-${number}`}
              href={`#claim-${number}`}
              aria-label={`Evidence for claim ${number}`}
            >
              {number}
            </a>
          </Fragment>
        ))}
      </sup>
      {flagged ? <span className={`${styles.tag} ${styles.bad}`}>not backed</span> : null}
    </span>
  );
}

export function EmailSheet({
  subject,
  lines,
  blocks,
  addedLine,
  children,
}: {
  subject: UnitView;
  /** From, To, CC: each a label and what stands beside it. */
  lines: { label: string; value: ReactNode; testId?: string }[];
  blocks: UnitView[][];
  /** What Rolish adds under the words when it sends them. Not part of what they wrote. */
  addedLine?: ReactNode;
  /** Attachments, under the text. */
  children?: ReactNode;
}) {
  return (
    <div className={styles.mail}>
      <h3 className={styles.subject}>
        <span className="visually-hidden">Subject: </span>
        <Unit unit={subject} />
      </h3>
      {lines.length > 0 ? (
        <dl className={styles.mailHead}>
          {lines.map((line) => (
            <div key={line.label}>
              <dt>{line.label}</dt>
              <dd data-testid={line.testId}>{line.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <div className={styles.prose} data-testid="email-body">
        {blocks.map((block, index) => (
          <p key={index}>
            <Units units={block} />
          </p>
        ))}
      </div>
      {addedLine ? (
        <p className={styles.addedLine} data-testid="added-line">
          {addedLine}
        </p>
      ) : null}
      {children}
    </div>
  );
}

export function CaseStudySheet({ title, blocks }: { title: UnitView; blocks: UnitView[][] }) {
  return (
    <div className={styles.desk}>
      <div className={`${styles.paper} ${styles.prose}`} data-testid="case-study-body">
        {title.text ? (
          <h3 className={styles.docTitle}>
            <Unit unit={title} />
          </h3>
        ) : null}
        {blocks.map((block, index) =>
          isHeading(block) ? (
            <h4 key={index}>
              <Units units={block} />
            </h4>
          ) : (
            <p key={index}>
              <Units units={block} />
            </p>
          ),
        )}
      </div>
    </div>
  );
}

const SECTION_NAMES = new Set(['Summary', 'Experience', 'Education', 'Skills']);

/** `units`: what the check found, by line. Lines without one are shown as they are. */
export function ResumeSheet({
  body,
  units = [],
  contact = [],
}: {
  body: string;
  units?: UnitView[];
  /** Goes under the name in the file. Not part of the text, so it is not edited here. */
  contact?: string[];
}) {
  const found = new Map(units.map((unit) => [unit.text, unit]));
  return (
    <div className={styles.desk}>
      <div className={`${styles.paper} ${styles.resume}`} data-testid="resume-body">
        {body.split('\n').map((raw, index) => {
          const text = raw.replace(/[ \t\u00a0]+/g, ' ').trim();
          if (text === '') return null;
          const unit = found.get(text) ?? plain(text);
          if (index === 0) {
            return (
              <Fragment key={index}>
                <h3 className={styles.name}>
                  <Unit unit={unit} />
                </h3>
                {contact.length > 0 ? (
                  <p className={styles.contact} data-testid="resume-contact">
                    {contact.join(' · ')}
                  </p>
                ) : null}
              </Fragment>
            );
          }
          if (SECTION_NAMES.has(text)) return <h4 key={index}>{text}</h4>;
          if (text.includes(' — ')) {
            // "Title — Company · dates · place": the dates and the place read more quietly.
            const cut = unit.state === 'plain' ? text.indexOf(' · ') : -1;
            return (
              <p key={index} className={styles.job}>
                {cut > 0 ? (
                  <>
                    {text.slice(0, cut)}
                    <span>{text.slice(cut)}</span>
                  </>
                ) : (
                  <Unit unit={unit} />
                )}
              </p>
            );
          }
          return (
            <p key={index} className={text.startsWith('•') ? styles.bullet : undefined}>
              <Unit unit={unit} />
            </p>
          );
        })}
      </div>
    </div>
  );
}
