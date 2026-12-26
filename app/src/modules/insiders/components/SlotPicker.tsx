'use client';

import { useId, useState } from 'react';
import { SelectField } from '@/components/ui';
import { formatDate, formatTime, indiaDateOf } from '../schedule';
import styles from './insiders.module.css';

/** Pick a day, then a time. All times are in India. */
export function SlotPicker({
  slots,
  value,
  onChange,
}: {
  slots: string[];
  value: string | null;
  onChange: (slot: string | null) => void;
}) {
  const name = useId();
  const days = [...new Set(slots.map((slot) => indiaDateOf(new Date(slot))))];
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked && days.includes(picked) ? picked : days[0];
  if (!day) {
    return <p className={styles.small}>No free time in the next four weeks for this length.</p>;
  }
  return (
    <>
      <SelectField
        label="Day"
        name="day"
        value={day}
        onChange={(event) => {
          setPicked(event.target.value);
          onChange(null);
        }}
      >
        {days.map((date) => (
          <option key={date} value={date}>
            {formatDate(date)}
          </option>
        ))}
      </SelectField>
      <fieldset className={styles.group}>
        <legend>Time (India, IST)</legend>
        <div className={styles.chips}>
          {slots
            .filter((slot) => indiaDateOf(new Date(slot)) === day)
            .map((slot) => (
              <label key={slot} className={styles.chip}>
                <input
                  type="radio"
                  name={name}
                  value={slot}
                  checked={value === slot}
                  onChange={() => onChange(slot)}
                />
                <span>{formatTime(new Date(slot))}</span>
              </label>
            ))}
        </div>
      </fieldset>
    </>
  );
}
