import styles from './tell.module.css';
import { BARS } from './use-recorder';

const HEIGHT = 48;
const LEAST = 3;

/** How loud it was, as bars. While recording the newest is at the right; decoration only. */
export function Bars({ levels, played }: { levels: number[]; played?: number }) {
  const all = [...Array.from({ length: Math.max(0, BARS - levels.length) }, () => 0), ...levels];
  return (
    <svg
      className={styles.bars}
      viewBox={`0 0 ${BARS * 6 - 3} ${HEIGHT}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {all.map((level, at) => {
        const height = Math.max(LEAST, level * HEIGHT);
        return (
          <rect
            key={at}
            x={at * 6}
            y={(HEIGHT - height) / 2}
            width={3}
            height={height}
            rx={1.5}
            data-on={played === undefined || at < played * BARS || undefined}
          />
        );
      })}
    </svg>
  );
}
