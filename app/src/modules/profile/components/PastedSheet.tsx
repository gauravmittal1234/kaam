import { Icon } from '@/components/ui';
import styles from './intake.module.css';

const HEADINGS: [string, RegExp][] = [
  ['Summary', /^(professional |career )?(summary|profile|objective)$/i],
  ['Experience', /^(work |professional )?(experience|history)$|^employment( history)?$/i],
  ['Education', /^education( and .+)?$|^academics?$/i],
  ['Skills', /^(key |core |technical )?skills?( and .+)?$/i],
  ['Projects', /^(key |personal )?projects$/i],
  ['Certifications', /^certifications?$/i],
];
const LINES_SHOWN = 60;

/** The section a line starts, from its own words. "Skills: SQL, Pricing" starts one too. */
function headingOf(line: string): string | null {
  const start = line.split(':')[0]!.trim();
  return HEADINGS.find(([, words]) => words.test(start))?.[0] ?? null;
}

/** The pasted words laid out as a page, so a bad copy is seen before it is sent. */
export function PastedSheet({ text }: { text: string }) {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const found = [...new Set(lines.flatMap((line) => headingOf(line) ?? []))];
  return (
    <div className={styles.forming}>
      {found.length > 0 ? (
        <ul aria-label="Sections in this text">
          {found.map((name) => (
            <li key={name}>
              <Icon name="check" size="sm" />
              {name}
            </li>
          ))}
        </ul>
      ) : null}
      <div className={styles.sheetNow} aria-hidden="true">
        {lines.length === 0 ? (
          <span>
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
        ) : (
          lines
            .slice(0, LINES_SHOWN)
            .map((line, index) =>
              index === 0 || headingOf(line) === line.replace(/:$/, '') ? (
                <b key={index}>{line}</b>
              ) : (
                <p key={index}>{line}</p>
              ),
            )
        )}
      </div>
    </div>
  );
}
