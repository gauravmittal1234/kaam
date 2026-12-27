import type { ReactNode } from 'react';
import { Button, Field, Icon, SelectField } from '@/components/ui';
import styles from './form.module.css';

/** The parts of the profile form: dates, where a line came from, and one job or school. */

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** Lines of the resume, one press away. */
export function Quotes({ quotes }: { quotes: string[] }) {
  if (quotes.length === 0) return null;
  return (
    <details className={styles.quotes}>
      <summary>From your resume</summary>
      <ul>
        {[...new Set(quotes)].map((quote) => (
          <li key={quote}>“{quote}”</li>
        ))}
      </ul>
    </details>
  );
}

/** Where one item came from. Nothing at all when the person typed it. */
export function Source({
  quote,
  isAgreed,
  onAgree,
}: {
  quote: string | null | undefined;
  isAgreed: boolean;
  onAgree: () => void;
}) {
  if (quote === undefined || (quote === null && isAgreed)) return null;
  if (quote) return <Quotes quotes={[quote]} />;
  return (
    <span className={styles.unsure}>
      <Icon name="alert" size="sm" />
      <span>We could not find this in your resume. Is it right?</span>
      <button type="button" onClick={onAgree}>
        It is right
      </button>
    </span>
  );
}

interface DateFieldProps {
  id?: string;
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function YearField({ onChange, ...rest }: DateFieldProps & { hideLabel?: boolean }) {
  return (
    <Field
      {...rest}
      onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 4))}
      inputMode="numeric"
      placeholder="Year"
      autoComplete="off"
    />
  );
}

export function MonthField({ onChange, ...rest }: DateFieldProps) {
  return (
    <SelectField {...rest} hideLabel onChange={(event) => onChange(event.target.value)}>
      <option value="">Month</option>
      {MONTHS.map((month, index) => (
        <option key={month} value={index + 1}>
          {month}
        </option>
      ))}
    </SelectField>
  );
}

export function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="ghost" iconOnly aria-label={label} title={label} onClick={onClick}>
      <Icon name="trash" size="sm" />
    </Button>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** One job or school: what it says, and its fields once the person presses Edit. */
export function EntryShell({
  what,
  title,
  subtitle,
  meta,
  badge,
  quotes,
  isOpen,
  onToggle,
  onRemove,
  read,
  children,
}: {
  /** "job 1": names the buttons and the group of fields. */
  what: string;
  title: string;
  subtitle: string;
  meta: string;
  badge?: ReactNode;
  quotes: string[];
  isOpen: boolean;
  onToggle: (isOpen: boolean) => void;
  onRemove: () => void;
  /** Shown while closed, under the title. */
  read: ReactNode;
  children: ReactNode;
}) {
  return (
    <fieldset className={styles.entry} aria-label={capital(what)} data-open={isOpen || undefined}>
      <div className={styles.entryHead}>
        {isOpen ? (
          <h3 className={styles.entryName}>{capital(what)}</h3>
        ) : (
          <div className={styles.entrySays}>
            <h3>{title}</h3>
            {subtitle ? <p>{subtitle}</p> : null}
            {meta ? <p className={styles.meta}>{meta}</p> : null}
            {badge}
          </div>
        )}
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={isOpen}
          aria-label={isOpen ? `Done with ${what}` : `Edit ${what}`}
          onClick={() => onToggle(!isOpen)}
        >
          {isOpen ? 'Done' : 'Edit'}
        </Button>
        <RemoveButton label={`Remove ${what}`} onClick={onRemove} />
      </div>
      {isOpen ? (
        children
      ) : (
        <div className={styles.entryRead}>
          {read}
          <Quotes quotes={quotes} />
        </div>
      )}
    </fieldset>
  );
}
