import type { ResumeDocSection, ResumeDocument, ResumeJob, ResumeLook } from '../types';
import styles from './sheet.module.css';

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');
/** Where a part of the page is changed, for the screen that picks parts on the sheet. */
function partOf(section: ResumeDocSection): string {
  if (section.kind === 'results' || section.kind === 'proof') return 'experience';
  if (section.kind === 'text') return 'extras';
  return section.title === 'Projects' ? 'projects' : section.kind;
}

/**
 * A resume drawn as its page, at whatever width it is given. The sizes are the PDF's own, in
 * points of an A4 sheet, so what is on screen is what comes out of the file.
 */
export function ResumeSheet({
  document,
  look,
  contactNote,
}: {
  document: ResumeDocument;
  look: ResumeLook;
  /** Said where the contact details go while there are none. Only the review asks for it. */
  contactNote?: string;
}) {
  const { format } = look;
  const hasSide = format === 'modern' || format === 'studio';
  const isSide = (section: ResumeDocSection) =>
    hasSide &&
    (section.kind === 'skills' ||
      section.kind === 'education' ||
      (format === 'studio' && section.title === 'Languages'));
  const side = document.sections.filter(isSide);
  const main = document.sections.filter((section) => !isSide(section));
  const contact = document.contact.map((item) => (
    <span key={`${item.kind}-${item.text}`}>{item.text}</span>
  ));
  if (contact.length === 0 && contactNote) {
    contact.push(
      <span key="note" className={styles.note}>
        {contactNote}
      </span>,
    );
  }
  return (
    <div className={styles.box}>
      <div className={join(styles.sheet, styles[format], styles[look.accent])}>
        <div className={styles.head} data-part="contact" data-dark={hasSide || undefined}>
          <p
            className={styles.name}
            data-spot="name"
            data-long={document.name.length > (format === 'studio' ? 26 : 22) || undefined}
          >
            {document.name}
          </p>
          {document.headline ? (
            <p className={styles.headline} data-spot="headline">
              {document.headline}
            </p>
          ) : null}
          {!hasSide && contact.length > 0 ? (
            <p className={styles.contact} data-spot="contact">
              {contact}
            </p>
          ) : null}
        </div>
        <div className={styles.main}>
          {main.map((section, index) => (
            <Section key={index} section={section} format={format} />
          ))}
        </div>
        {hasSide && (side.length > 0 || contact.length > 0) ? (
          <div className={styles.side} data-dark={format === 'studio' || undefined}>
            {contact.length > 0 ? (
              <div className={styles.section} data-part="contact">
                <p className={styles.heading}>Contact</p>
                <div className={styles.list} data-spot="contact">
                  {contact}
                </div>
              </div>
            ) : null}
            {side.map((section, index) => (
              <Section key={index} section={section} format={format} isSide />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface SectionProps {
  section: ResumeDocSection;
  format: ResumeLook['format'];
  isSide?: boolean;
}

function Section(props: SectionProps) {
  const { section } = props;
  return (
    <div className={styles.section} data-part={partOf(section)} data-kind={section.kind}>
      <p className={styles.heading}>{section.title}</p>
      <div>
        <Body {...props} />
      </div>
    </div>
  );
}

function Body({ section, format, isSide }: SectionProps) {
  switch (section.kind) {
    case 'summary':
      return section.paragraphs.map((text, index) => <p key={index}>{text}</p>);
    case 'text':
      return section.isList ? (
        <Points lines={section.lines} />
      ) : (
        section.lines.map((text, index) => <p key={index}>{text}</p>)
      );
    case 'results': {
      const areTiles = section.items.every((item) => item.figure);
      return (
        <div className={areTiles ? styles.tiles : styles.results}>
          {section.items.map((item, index) => (
            <div key={index}>
              {item.figure ? <p className={styles.figure}>{item.figure}</p> : null}
              <p data-spot="line">{item.text}</p>
              <p className={styles.from}>{item.from}</p>
            </div>
          ))}
        </div>
      );
    }
    case 'proof':
      return section.skills.map((skill) => (
        <div key={skill.name} className={styles.job}>
          <p className={join(styles.title, styles.skill)}>{skill.name}</p>
          <ul>
            {skill.points.map((item, index) => (
              <li key={index}>
                <span data-spot="line">{item.text}</span>{' '}
                <span className={styles.from}>{item.from}</span>
              </li>
            ))}
          </ul>
        </div>
      ));
    case 'experience':
      return section.jobs.map((job, index) => <Job key={index} job={job} format={format} />);
    case 'education':
      if (format === 'campus') {
        const hasMarks = section.entries.some((entry) => entry.marks);
        return section.entries.map((entry, index) => (
          <div key={index} className={styles.marks} data-marks={hasMarks || undefined}>
            <b>{entry.title}</b>
            <span>{entry.place}</span>
            {hasMarks ? <b>{entry.marks}</b> : null}
            <span className={styles.from}>{entry.dates}</span>
          </div>
        ));
      }
      return section.entries.map((entry, index) => (
        <Job
          key={index}
          format={format}
          job={{
            title: entry.title,
            company: entry.place,
            location: entry.marks ?? null,
            dates: entry.dates,
            points: [],
          }}
        />
      ));
    case 'skills':
      if (isSide) {
        return (
          <div className={styles.list}>
            {section.skills.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </div>
        );
      }
      return section.groups ? (
        section.groups.map((group) => (
          <p key={group.title} className={styles.group}>
            <b>{group.title}</b>
            <span>{group.skills.join(', ')}</span>
          </p>
        ))
      ) : (
        <p>{section.skills.join(', ')}</p>
      );
  }
}

function Points({ lines }: { lines: string[] }) {
  return (
    <ul className={styles.points}>
      {lines.map((text, index) => (
        <li key={index}>{text}</li>
      ))}
    </ul>
  );
}

function Job({ job, format }: { job: ResumeJob; format: ResumeLook['format'] }) {
  // A consulting resume names the employer first, with the place and the dates at the edge.
  const isEmployerFirst = format === 'consulting' && job.company !== null;
  const where = isEmployerFirst
    ? job.title
    : [job.company, job.location].filter(Boolean).join(' · ');
  return (
    <div className={styles.job}>
      <div className={styles.jobHead}>
        <p className={styles.title} data-spot={isEmployerFirst ? undefined : 'job'}>
          {isEmployerFirst ? job.company : job.title}
        </p>
        {isEmployerFirst && job.location ? <p className={styles.place}>{job.location}</p> : null}
        {where ? (
          <p className={styles.where} data-spot={isEmployerFirst ? 'job' : undefined}>
            {where}
          </p>
        ) : null}
        {job.dates ? <p className={styles.dates}>{job.dates}</p> : null}
      </div>
      {job.link ? <p className={styles.link}>{job.link.text}</p> : null}
      {job.points.length > 0 ? <Points lines={job.points} /> : null}
    </div>
  );
}
