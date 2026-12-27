import styles from './network.module.css';

/** The side panel beside a profile, drawn. Nobody real: the profile is blank lines. */
export function PanelPicture() {
  return (
    <div
      className={styles.picture}
      role="img"
      aria-label="A LinkedIn profile, with Rolish open beside it"
    >
      <div className={styles.window}>
        <div className={styles.profile}>
          <i className={styles.banner} />
          <i className={styles.face} />
          <i className={styles.bar1} />
          <i className={styles.bar2} />
          <i className={styles.block} />
          <i className={styles.block} />
        </div>
        <div className={styles.side}>
          <b>
            <i />
            Rolish
          </b>
          <span>Who is this?</span>
          <i className={styles.input} />
          <i className={styles.input} />
          <em>Save</em>
          <span>Jobs that fit you here</span>
          <i className={styles.job} />
          <i className={styles.job} />
        </div>
      </div>
    </div>
  );
}
