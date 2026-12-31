'use client';

import { useState } from 'react';
import { Field, Segmented, SelectField, TextAreaField } from '@/components/ui';
import {
  ATTENDEES_LIMIT,
  DURATIONS,
  durationText,
  FORMATS,
  NOTE_LIMIT,
  PLACE_LIMIT,
  type InterviewFormat,
} from '../types';

const PLACE: Record<InterviewFormat, { label: string; hint: string }> = {
  video: { label: 'Video link', hint: 'Starts with https://. You can add it later.' },
  phone: { label: 'Phone number', hint: 'The number to call, or who calls whom.' },
  onsite: { label: 'Address', hint: 'Where to come, and who to ask for.' },
};
/** What fits on a third of a phone. The full words are on the interview itself. */
const SHORT: Record<InterviewFormat, string> = {
  video: 'Video',
  phone: 'Phone',
  onsite: 'In person',
};

export interface InterviewFormValues {
  durationMinutes: number;
  format: InterviewFormat;
  place: string;
  attendees: string;
  note: string;
}
export const EMPTY: InterviewFormValues = {
  durationMinutes: 45,
  format: 'video',
  place: '',
  attendees: '',
  note: '',
};

/** How they meet, for how long, where, and who comes. */
export function DetailFields({
  initial,
  withLength = true,
  noteLabel,
  lengths = DURATIONS,
  onLength,
}: {
  initial: InterviewFormValues;
  withLength?: boolean;
  noteLabel: string;
  lengths?: readonly number[];
  onLength?: (minutes: number) => void;
}) {
  const [format, setFormat] = useState(initial.format);
  return (
    <>
      {withLength ? (
        <>
          <Segmented
            label="Format"
            isBlock
            options={FORMATS.map((value) => ({ value, label: SHORT[value] }))}
            current={format}
            onChange={setFormat}
          />
          <input type="hidden" name="format" value={format} />
          <SelectField
            label="Length"
            name="duration"
            defaultValue={initial.durationMinutes}
            onChange={(event) => onLength?.(Number(event.target.value))}
          >
            {lengths.map((minutes) => (
              <option key={minutes} value={minutes}>
                {durationText(minutes)}
              </option>
            ))}
          </SelectField>
        </>
      ) : null}
      <Field
        key={format}
        label={PLACE[format].label}
        hint={PLACE[format].hint}
        name="place"
        defaultValue={format === initial.format ? initial.place : ''}
        maxLength={PLACE_LIMIT}
        required={format === 'onsite'}
      />
      <Field
        label="Who will be there"
        name="attendees"
        defaultValue={initial.attendees}
        maxLength={ATTENDEES_LIMIT}
      />
      <TextAreaField
        label={noteLabel}
        name="note"
        rows={2}
        defaultValue={initial.note}
        maxLength={NOTE_LIMIT}
      />
    </>
  );
}

export const detailsFrom = (form: FormData) => ({
  place: String(form.get('place') ?? ''),
  attendees: String(form.get('attendees') ?? ''),
  note: String(form.get('note') ?? ''),
});
export const valuesFrom = (form: FormData) => ({
  ...detailsFrom(form),
  format: form.get('format'),
  durationMinutes: Number(form.get('duration')),
});
