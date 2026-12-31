import styles from './Switch.module.css';

/** On or off, at the press. The words say what is on when it is on. */
export function Switch({
  label,
  isOn,
  onChange,
  disabled,
  isLabelHidden,
}: {
  label: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
  disabled?: boolean;
  /** The words stand beside it already: here they are only heard. */
  isLabelHidden?: boolean;
}) {
  return (
    <label className={styles.switch}>
      <input
        type="checkbox"
        role="switch"
        checked={isOn}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <i aria-hidden="true" />
      <span className={isLabelHidden ? 'visually-hidden' : undefined}>{label}</span>
    </label>
  );
}
