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
  error?: string;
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
