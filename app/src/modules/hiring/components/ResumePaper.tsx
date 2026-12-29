import { Icon } from '@/components/ui';
import { resumeFromPitch } from '@/modules/resumes/pitch-document';
import styles from './resume.module.css';

/**
 * The resume they sent, set as the page it is: the same words, in the same order, as the PDF
 * beside it. Rendered as text, never as markup.
 */
export function ResumePaper({ body }: { body: string }) {
  const resume = resumeFromPitch(body);
  return (
    <article className={styles.page} data-testid="resume-page">
      <header>
        <h3>{resume.name}</h3>
        {resume.headline ? <p>{resume.headline}</p> : null}
      </header>
      {resume.sections.map((section, at) => (
        <section key={at}>
          {section.title ? <h4>{section.title}</h4> : null}
          {section.kind === 'summary'
            ? section.paragraphs.map((text, index) => <p key={index}>{text}</p>)
            : null}
          {section.kind === 'experience'
            ? section.jobs.map((job, index) => (
                <div key={index} className={styles.job}>
                  <div className={styles.line}>
                    <h5>{job.title}</h5>
                    {job.dates ? <span>{job.dates}</span> : null}
                  </div>
                  {job.company || job.location ? (
                    <p className={styles.place}>
                      {[job.company, job.location].filter(Boolean).join(' · ')}
                    </p>
                  ) : null}
                  {job.points.length > 0 ? (
                    <ul>
                      {job.points.map((point, line) => (
                        <li key={line}>{point}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ))
            : null}
          {section.kind === 'education'
            ? section.entries.map((entry, index) => (
                <div key={index} className={styles.job}>
                  <div className={styles.line}>
                    <h5>{entry.title}</h5>
                    {entry.dates ? <span>{entry.dates}</span> : null}
                  </div>
                  {entry.place ? <p className={styles.place}>{entry.place}</p> : null}
                </div>
              ))
            : null}
          {section.kind === 'skills' ? <p>{section.skills.join(', ')}</p> : null}
          {section.kind === 'text'
            ? section.lines.map((text, index) => <p key={index}>{text}</p>)
            : null}
        </section>
      ))}
    </article>
  );
}

/** The same resume as a file. */
export function ResumeDownload({ applicationId }: { applicationId: number }) {
  return (
    <a
      className={styles.download}
      href={`/api/hiring/applications/${applicationId}/resume`}
      download
      data-testid="download-resume"
    >
      <Icon name="download" size="sm" />
      Download PDF
    </a>
  );
}
