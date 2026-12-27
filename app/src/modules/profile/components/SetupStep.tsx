import styles from './form.module.css';

/** Setting up is two steps: the profile, then what the person wants. */
export function SetupStep({ step }: { step: 1 | 2 }) {
  return (
    <p className={styles.step} data-step={step}>
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      Step {step} of 2
    </p>
  );
}
