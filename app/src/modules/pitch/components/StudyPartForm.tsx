'use client';

import { useState } from 'react';
import { UnsavedBack } from '@/components/forms/UnsavedNote';
import { Button, Field, Icon, TextAreaField } from '@/components/ui';
import {
  itemsOf,
  LABELS,
  MAX_WEEKS,
  type LineKey,
  type StudyKind,
  type StudyLine,
  type StudySection,
} from '@/modules/study/read';
import { Problem } from './PitchControls';
import styles from './study-review.module.css';

/** Written by the program again on every save. */
const HIDDEN: LineKey[] = ['source', 'start'];
/** A name or a few words: one line is enough. */
const SHORT: LineKey[] = ['picked', 'other', 'step', 'main', 'support', 'guard', 'where', 'often'];
const NAMED: Partial<Record<LineKey, string>> = {
  text: 'Paragraph',
  did: 'What you did, as your resume says it',
  figure: 'Shown large',
  picked: 'Option',
  other: 'Option',
  step: 'Phase',
  do: 'What you would do',
  outcome: 'Done by the end of it',
};
/** What can be added to a part, and what a new one begins with. */
const MORE: Partial<Record<StudyKind, { label: string; keys: LineKey[]; most: number }>> = {
  problem: { label: 'Add a fact', keys: ['fact'], most: 6 },
  fit: { label: 'Add a paragraph', keys: ['text'], most: 4 },
  proof: { label: 'Add something you did', keys: ['did', 'here'], most: 6 },
  options: {
    label: 'Add an option',
    keys: ['other', 'what', 'gain', 'price', 'why'],
    most: 5,
  },
  plan: { label: 'Add a phase', keys: ['step', 'do', 'outcome'], most: 6 },
  week: { label: 'Add a line', keys: ['do'], most: 8 },
  measures: { label: 'Add a measure', keys: ['support', 'counts', 'where', 'often'], most: 6 },
  risks: { label: 'Add a risk', keys: ['risk', 'answer'], most: 6 },
  needs: { label: 'Add a line', keys: ['need'], most: 8 },
  questions: { label: 'Add a question', keys: ['question'], most: 6 },
  impact: { label: 'Add a paragraph', keys: ['text'], most: 4 },
};
/** Without these it is no longer a case study. */
const HELD: StudyKind[] = ['summary', 'problem', 'plan'];
const LONGEST = 900;

const isBlank = (line: StudyLine) => line.text.trim() === '';

/** One part of the case study as a form, in the place where it is read. */
export function StudyPartForm({
  draft,
  onChange,
  onSave,
  onCancel,
  pending,
  error,
  backFrom,
}: {
  draft: StudySection;
  onChange: (next: StudySection) => void;
  /** Null: the part is left out. */
  onSave: (part: StudySection | null) => void;
  onCancel: () => void;
  pending: boolean;
  error: string | null;
  /** When the words in it were typed on an earlier visit. */
  backFrom: string | null;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const { lead, items } = itemsOf(draft);
  const more = MORE[draft.kind];
  const count = items.length > 0 ? items.length : draft.lines.length;
  const set = (lines: StudyLine[]) => {
    setProblem(null);
    onChange({ ...draft, lines });
  };
  const change = (line: StudyLine, next: Partial<StudyLine>) =>
    set(draft.lines.map((each) => (each === line ? { ...each, ...next } : each)));
  const without = (gone: StudyLine[]) => {
    const rest = draft.lines.filter((line) => !gone.includes(line));
    const first = rest.findIndex((line) => line.key === 'other');
    // One of the options is always the one chosen.
    set(
      gone.some((line) => line.key === 'picked') && first >= 0
        ? rest.map((line, index) => (index === first ? { ...line, key: 'picked' } : line))
        : rest,
    );
  };
  const add = (keys: LineKey[], after?: StudyLine) => {
    const last = items.at(-1)?.[0]?.weeks?.[1] ?? 0;
    const week = Math.min(MAX_WEEKS, last + 1);
    const lines = keys.map((key): StudyLine => ({
      key,
      text: '',
      ...(key === 'step' ? { weeks: [week, week] } : {}),
    }));
    const at = after ? draft.lines.indexOf(after) + 1 : draft.lines.length;
    set([...draft.lines.slice(0, at), ...lines, ...draft.lines.slice(at)]);
  };
  const save = () => {
    const lines = draft.lines.filter((line) => !isBlank(line));
    const open = items.find((item) => item[0] && isBlank(item[0]) && !item.every(isBlank));
    if (open) {
      setProblem('One of these has no name yet. Fill in its first line, or remove it.');
      return;
    }
    if (!lines.some((line) => !HIDDEN.includes(line.key))) {
      if (HELD.includes(draft.kind)) setProblem('This part cannot be empty.');
      else onSave(null);
      return;
    }
    onSave({ ...draft, headline: draft.headline?.trim() || null, lines });
  };

  const field = (line: StudyLine, index: number, isAgain = false) => {
    if (HIDDEN.includes(line.key)) return null;
    const label = NAMED[line.key] ?? LABELS[draft.kind][line.key] ?? 'Paragraph';
    const wiring = {
      name: `${line.key}-${index}`,
      label,
      hideLabel: isAgain,
      value: line.text,
      maxLength: LONGEST,
      onChange: (event: { target: { value: string } }) =>
        change(line, { text: event.target.value }),
    };
    return SHORT.includes(line.key) || line.key === 'figure' ? (
      <Field
        key={index}
        {...wiring}
        hint={
          line.key === 'figure' ? 'Only words that stand in the sentence above, exactly.' : null
        }
      />
    ) : (
      <TextAreaField key={index} {...wiring} rows={2} />
    );
  };
  const loose = lead.filter((line) => !HIDDEN.includes(line.key));
  return (
    <form
      noValidate
      className={styles.form}
      data-testid="study-part-form"
      aria-label={draft.name}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <p className={styles.formName}>{draft.name}</p>
      {backFrom ? <UnsavedBack when={backFrom} /> : null}
      {draft.kind === 'summary' ? null : (
        <Field
          name="headline"
          label="Headline"
          hint={`Left empty, it reads “${draft.name}”.`}
          value={draft.headline ?? ''}
          maxLength={160}
          onChange={(event) => onChange({ ...draft, headline: event.target.value })}
        />
      )}
      {loose.map((line, at) => {
        // A list of the same thing is named once. A part that is not one names each line.
        const isAgain = at > 0 && loose[at - 1]?.key === line.key && line.key !== 'text';
        const canGo = !['problem', 'proposal', 'first'].includes(line.key) && loose.length > 1;
        return (
          <div
            key={draft.lines.indexOf(line)}
            className={styles.line}
            data-again={isAgain || undefined}
          >
            {field(line, draft.lines.indexOf(line), isAgain)}
            {canGo ? <Remove onClick={() => without([line])} /> : null}
          </div>
        );
      })}
      {items.map((item, at) => {
        const first = item[0]!;
        const doing = item.filter((line) => line.key === 'do');
        return (
          <fieldset key={at} className={styles.item}>
            <legend className="visually-hidden">
              {first.text || `${NAMED[first.key] ?? 'Item'} ${at + 1}`}
            </legend>
            {items.length > 1 ? <Remove onClick={() => without(item)} /> : null}
            {draft.kind === 'options' ? (
              <label className={styles.pick}>
                <input
                  type="radio"
                  name="picked"
                  checked={first.key === 'picked'}
                  onChange={() =>
                    set(
                      draft.lines.map((line) =>
                        line === first
                          ? { ...line, key: 'picked' }
                          : line.key === 'picked'
                            ? { ...line, key: 'other' }
                            : line,
                      ),
                    )
                  }
                />
                This is my pick
              </label>
            ) : null}
            {first.weeks ? <Weeks line={first} onChange={change} /> : null}
            {item.map((line) => {
              const index = draft.lines.indexOf(line);
              const isAgain = line.key === 'do' && line !== doing[0];
              return line.key === 'do' && doing.length > 1 ? (
                <div key={index} className={styles.line} data-again={isAgain || undefined}>
                  {field(line, index, isAgain)}
                  <Remove onClick={() => without([line])} />
                </div>
              ) : (
                field(line, index)
              );
            })}
            {draft.kind === 'plan' && doing.length < 6 ? (
              <Button size="sm" variant="ghost" onClick={() => add(['do'], doing.at(-1) ?? first)}>
                <Icon name="plus" size="sm" />
                Add something to do
              </Button>
            ) : null}
          </fieldset>
        );
      })}
      {more && count < more.most + (items.length > 0 ? 0 : 4) ? (
        <div>
          <Button size="sm" onClick={() => add(more.keys)}>
            <Icon name="plus" size="sm" />
            {more.label}
          </Button>
        </div>
      ) : null}
      <Problem error={problem ?? error} />
      <div className={styles.buttons}>
        <Button type="submit" variant="primary" busy={pending}>
          Save this part
        </Button>
        <Button variant="ghost" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
        {HELD.includes(draft.kind) ? null : (
          <Button variant="ghost" disabled={pending} onClick={() => onSave(null)}>
            Leave this part out
          </Button>
        )}
      </div>
      <p className={styles.note}>
        Sentences you change are marked “not checked” until you ask for a re-check.
      </p>
    </form>
  );
}

function Remove({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className={styles.remove} aria-label="Remove" onClick={onClick}>
      <Icon name="trash" size="sm" />
    </button>
  );
}

function Weeks({
  line,
  onChange,
}: {
  line: StudyLine;
  onChange: (line: StudyLine, next: Partial<StudyLine>) => void;
}) {
  const [from, to] = line.weeks ?? [1, 1];
  const options = (least: number) =>
    Array.from({ length: MAX_WEEKS - least + 1 }, (_, index) => (
      <option key={index} value={least + index}>
        {least + index}
      </option>
    ));
  return (
    <div className={styles.weeks}>
      <label>
        From week
        <select
          value={from}
          onChange={(event) => {
            const next = Number(event.target.value);
            onChange(line, { weeks: [next, Math.max(next, to)] });
          }}
        >
          {options(1)}
        </select>
      </label>
      <label>
        <span aria-hidden="true">to</span>
        <select
          aria-label="To week"
          value={to}
          onChange={(event) => onChange(line, { weeks: [from, Number(event.target.value)] })}
        >
          {options(from)}
        </select>
      </label>
    </div>
  );
}
