import { Icon } from '@/components/ui';
import styles from './pitch-downloads.module.css';

const LABEL = {
  'resume.pdf': 'PDF',
  'resume.docx': 'Word',
  'case-study.pdf': 'PDF',
} as const;

/** The documents of a pitch as files, for a company's own form. */
export function PitchDownloads({
  pitchId,
  files,
}: {
  pitchId: number;
  files: (keyof typeof LABEL)[];
}) {
  return (
    <div className={styles.row}>
      {files.map((file) => (
        <a key={file} href={`/api/pitches/${pitchId}/files/${file}`} download>
          <Icon name="download" size="sm" />
          <span className="visually-hidden">Download as </span>
          {LABEL[file]}
        </a>
      ))}
    </div>
  );
}
