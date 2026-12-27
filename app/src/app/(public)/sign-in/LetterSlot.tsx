import styles from './SignIn.module.css';

/** A written slip going through a letter-slot: one pitch, posted to one job. Decorative. */
export function LetterSlot() {
  return (
    <svg
      className={styles.art}
      viewBox="0 0 520 420"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {/* Everything under the lower edge of the slot is behind the door. */}
        <clipPath id="slot-front">
          <rect x="0" y="-120" width="520" height="444" />
        </clipPath>
        <clipPath id="slot-plate">
          <rect x="52" y="240" width="416" height="84" />
        </clipPath>
        <linearGradient
          id="slot-dark"
          x1="0"
          y1="282"
          x2="0"
          y2="324"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="var(--ink)" stopOpacity="0" />
          <stop offset="1" stopColor="var(--ink)" stopOpacity="0.72" />
        </linearGradient>
      </defs>

      {/* the plate and its opening */}
      <rect x="52" y="240" width="416" height="130" rx="22" fill="var(--ink)" />
      <path
        d="M74 241h372"
        stroke="var(--ind-band)"
        strokeOpacity="0.35"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <rect x="100" y="286" width="320" height="38" rx="12" fill="#000" />
      <path
        d="M112 325h296"
        stroke="var(--ind-band)"
        strokeOpacity="0.45"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <g stroke="var(--ind-band)" strokeOpacity="0.5" strokeWidth="1.5" strokeLinecap="round">
        <circle cx="76" cy="305" r="6" />
        <path d="M73 308l6-6" />
        <circle cx="444" cy="305" r="6" />
        <path d="M441 302l6 6" />
      </g>

      {/* the shadow the slip throws on the plate */}
      <g clipPath="url(#slot-plate)">
        <g className={styles.slip}>
          <path
            d="M162 30h208v360H162z"
            fill="#000"
            fillOpacity="0.35"
            transform="rotate(-3 260 305)"
          />
        </g>
      </g>

      <g clipPath="url(#slot-front)">
        <g className={styles.slip}>
          <g transform="rotate(-3 260 305)">
            <path d="M156 28a6 6 0 016-6h164l38 38v340H156z" fill="var(--mar)" />
            {/* the turned corner */}
            <path d="M326 22l38 38h-32a6 6 0 01-6-6z" fill="var(--mar-soft)" />
            {/* the crease, and the half under it a little darker */}
            <path d="M156 178h208v222H156z" fill="var(--mar-text)" fillOpacity="0.1" />
            <path d="M156 178h208" stroke="var(--mar-text)" strokeOpacity="0.35" />

            <circle cx="188" cy="62" r="13" fill="var(--ink)" />
            <rect x="212" y="51" width="84" height="9" rx="4.5" fill="var(--ink)" />
            <rect
              x="212"
              y="67"
              width="56"
              height="7"
              rx="3.5"
              fill="var(--ink)"
              fillOpacity="0.5"
            />
            <g fill="var(--ink)" fillOpacity="0.42">
              <rect x="176" y="102" width="168" height="7" rx="3.5" />
              <rect x="176" y="120" width="150" height="7" rx="3.5" />
              <rect x="176" y="156" width="162" height="7" rx="3.5" />
              <rect x="176" y="196" width="168" height="7" rx="3.5" />
              <rect x="176" y="214" width="138" height="7" rx="3.5" />
              <rect x="176" y="232" width="92" height="7" rx="3.5" />
            </g>
            {/* the one line that was written for this job */}
            <rect x="176" y="138" width="124" height="7" rx="3.5" fill="var(--ink)" />
          </g>
        </g>
        <rect x="100" y="286" width="320" height="38" fill="url(#slot-dark)" />
      </g>
    </svg>
  );
}
