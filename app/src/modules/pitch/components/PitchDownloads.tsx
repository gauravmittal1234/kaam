import { Icon } from '@/components/ui';
import styles from './pitch-downloads.module.css';

const FILES = [
  { name: 'Case study', files: [['case-study.pdf', 'PDF']] },
  {
    name: 'Resume',
    files: [
      ['resume.pdf', 'PDF'],
      ['resume.docx', 'Word'],
    ],
  },
] as const;

/** The documents of a pitch as files, for a company's own form. */
export function PitchDownloads({ pitchId }: { pitchId: number }) {
  return (
    <ul className={styles.files}>
      {FILES.map((document) => (
        <li key={document.name}>
          <span className={styles.icon}>
            <Icon name="file" />
          </span>
          <b>{document.name}</b>
          {document.files.map(([file, kind]) => (
            <a key={file} href={`/api/pitches/${pitchId}/files/${file}`} download>
              <Icon name="download" size="sm" />
              <span className="visually-hidden">
                Download the {document.name.toLowerCase()} as{' '}
              </span>
              {kind}
            </a>
          ))}
        </li>
      ))}
    </ul>
  );
}
