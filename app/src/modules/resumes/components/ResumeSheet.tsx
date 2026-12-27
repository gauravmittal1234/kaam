import type { ResumeDocSection, ResumeDocument, ResumeJob, ResumeLook } from '../types';
import styles from './sheet.module.css';

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

/**
 * A resume drawn as its page, at whatever width it is given. The sizes are the PDF's own, in
 * points of an A4 sheet, so what is on screen is what comes out of the file.
 */
export function ResumeSheet({ document, look }: { document: ResumeDocument; look: ResumeLook }) {
  const isModern = look.format === 'modern';
  const isSide = (section: ResumeDocSection) =>
    isModern && (section.kind === 'skills' || section.kind === 'education');
  const side = document.sections.filter(isSide);
  const main = document.sections.filter((section) => !isSide(section));
  const contact = document.contact.map((item) => (
    <span key={`${item.kind}-${item.text}`}>{item.text}</span>
  ));
  return (
    <div className={styles.box}>
      <div className={join(styles.sheet, styles[look.format], styles[look.accent])}>
        <div className={styles.head} data-part="contact">
          <p className={styles.name}>{document.name}</p>
          {document.headline ? <p className={styles.headline}>{document.headline}</p> : null}
          {!isModern && contact.length > 0 ? <p className={styles.contact}>{contact}</p> : null}
        </div>
        <div className={styles.main}>
          {main.map((section) => (
            <Section key={section.kind} section={section} />
          ))}
        </div>
        {isModern && (side.length > 0 || contact.length > 0) ? (
          <div className={styles.side}>
            {contact.length > 0 ? (
              <div className={styles.section} data-part="contact">
                <p className={styles.heading}>Contact</p>
                <div className={styles.list}>{contact}</div>
              </div>
            ) : null}
            {side.map((section) => (
              <Section key={section.kind} section={section} isSide />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Section({ section, isSide }: { section: ResumeDocSection; isSide?: boolean }) {
  return (
    <div
      className={styles.section}
      // Where it is changed, for the screen that picks parts on the sheet.
      data-part={section.kind === 'results' ? 'experience' : section.kind}
    >
      <p className={styles.heading}>{section.title}</p>
      <Body section={section} isSide={isSide} />
    </div>
  );
}

function Body({ section, isSide }: { section: ResumeDocSection; isSide?: boolean }) {
  switch (section.kind) {
    case 'summary':
      return section.paragraphs.map((text, index) => <p key={index}>{text}</p>);
    case 'text':
      return section.lines.map((text, index) => <p key={index}>{text}</p>);
    case 'results':
      return (
        <div className={styles.results}>
          {section.items.map((item, index) => (
            <div key={index}>
              <p>{item.text}</p>
              <p>{item.from}</p>
            </div>
          ))}
        </div>
      );
    case 'experience':
      return section.jobs.map((job, index) => <Job key={index} job={job} />);
    case 'education':
      return section.entries.map((entry, index) => (
        <Job
          key={index}
          job={{
            title: entry.title,
            company: entry.place,
            location: null,
            dates: entry.dates,
            points: [],
          }}
        />
      ));
    case 'skills':
      return isSide ? (
        <div className={styles.list}>
          {section.skills.map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
      ) : (
        <p>{section.skills.join(', ')}</p>
      );
  }
}

function Job({ job }: { job: ResumeJob }) {
  const where = [job.company, job.location].filter(Boolean).join(' · ');
  return (
    <div className={styles.job}>
      <div className={styles.jobHead}>
        <p className={styles.title}>{job.title}</p>
        {where ? <p className={styles.where}>{where}</p> : null}
        {job.dates ? <p className={styles.dates}>{job.dates}</p> : null}
      </div>
      {job.points.length > 0 ? (
        <ul>
          {job.points.map((text, index) => (
            <li key={index}>{text}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
