import styles from './Skeleton.module.css';

/** The shape of what is on its way: a title and `lines` lines under it. */
export function Skeleton({ lines = 2 }: { lines?: number }) {
  return (
    <div className={styles.block} aria-hidden="true">
      {Array.from({ length: lines + 1 }, (_, index) => (
        <span key={index} />
      ))}
    </div>
  );
}
