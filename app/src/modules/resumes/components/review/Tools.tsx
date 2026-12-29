'use client';

import { useState } from 'react';
import { Button, Field, Icon, SelectField } from '@/components/ui';
import { jobKeys } from '../../build';
import type { ReviewInput } from '../../review/engine';
import { isSame } from '../../review/skills';
import type { Dates, Edit, Finding, Tool, YearMonth } from '../../review/types';
import { MAX_LINKS, resumeSettingsSchema, safeLink } from '../../types';
import styles from './review.module.css';

/**
 * The small forms, for what picking a sentence cannot answer. Each one hands back the change it
 * would make, or what is still missing.
 */

export type Draft = { edits: Edit[] } | { problem: string };
interface ToolProps<Kind extends Tool['kind']> {
  tool: Extract<Tool, { kind: Kind }>;
  input: ReviewInput;
  ownEmail: string;
  problem: string | null;
  onDraft: (draft: Draft) => void;
}

/** The words for the button that does it. */
export function toolAction(tool: Tool, finding: Finding): string {
  switch (tool.kind) {
    case 'skills':
      return tool.take.length > 0 ? 'Take them off' : 'Add to my skills';
    case 'contact':
      return 'Put it on my resume';
    case 'dates':
      return 'Save the dates';
    case 'hide':
      return 'Hide these lines';
    case 'gap':
      return 'Add this line';
    default:
      return finding.title;
  }
}

/** What the form would do before anything in it was touched. */
export function emptyDraft(tool: Tool): Draft {
  switch (tool.kind) {
    case 'skills':
      return { problem: 'Pick at least one skill.' };
    case 'hide':
      return { problem: 'Pick at least one line.' };
    case 'gap':
      return { problem: 'Pick what fits, or write your own.' };
    case 'contact':
      return { problem: 'Fill in one of these first.' };
    default:
      return { problem: 'Change the dates first.' };
  }
}

function toggled(list: string[], item: string): string[] {
  return list.includes(item) ? list.filter((one) => one !== item) : [...list, item];
}

export function SkillsTool({ tool, input, problem, onDraft }: ToolProps<'skills'>) {
  const own = input.source.skills;
  const isTaking = tool.take.length > 0;
  const [picked, setPicked] = useState<string[]>([]);
  const [typed, setTyped] = useState('');
  const update = (names: string[], text: string) => {
    setPicked(names);
    setTyped(text);
    if (isTaking) {
      onDraft(
        names.length > 0
          ? {
              edits: [
                { kind: 'skills', from: own, to: own.filter((name) => !names.includes(name)) },
              ],
            }
          : emptyDraft(tool),
      );
      return;
    }
    const added = [...names, ...text.split(',').map((name) => name.trim().slice(0, 80))].filter(
      (name, index, all) =>
        name !== '' &&
        !own.some((skill) => isSame(skill, name)) &&
        all.findIndex((other) => isSame(other, name)) === index,
    );
    onDraft(
      added.length > 0
        ? { edits: [{ kind: 'skills', from: own, to: [...own, ...added] }] }
        : emptyDraft(tool),
    );
  };
  const names = isTaking ? tool.take : tool.add.map((item) => item.name);
  return (
    <div className={styles.tool}>
      {names.length > 0 ? (
        <fieldset className={styles.chips}>
          <legend>{isTaking ? 'Press the ones to take off' : 'Press the ones you know'}</legend>
          {names.map((name) => (
            <label key={name}>
              <input
                type="checkbox"
                checked={picked.includes(name)}
                onChange={() => update(toggled(picked, name), typed)}
              />
              <span>
                <Icon
                  name={
                    picked.includes(name) ? (isTaking ? 'x' : 'check') : isTaking ? 'dash' : 'plus'
                  }
                  size="sm"
                />
                {name}
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
      {isTaking ? null : (
        <Field
          label={names.length > 0 ? 'Any others' : 'Your skills'}
          name="skills"
          placeholder="Excel, stock planning, Marathi"
          hint="Put a comma between two."
          maxLength={400}
          autoComplete="off"
          value={typed}
          onChange={(event) => update(picked, event.target.value)}
        />
      )}
      <Problem text={problem} />
    </div>
  );
}

export function ContactTool({ tool, input, ownEmail, problem, onDraft }: ToolProps<'contact'>) {
  const { contact } = input.settings;
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [link, setLink] = useState('');
  const wrong = (field: 'email' | 'phone', value: string) => {
    const checked = resumeSettingsSchema.shape.contact.shape[field].safeParse(value);
    return checked.success ? null : (checked.error.issues[0]?.message ?? 'Check this.');
  };
  // Said at the field it is about. What is about none of them stands under the form.
  const wrongAt = !problem
    ? null
    : email.trim() && wrong('email', email.trim())
      ? 'email'
      : phone.trim() && wrong('phone', phone.trim())
        ? 'phone'
        : link.trim() && !safeLink(link.trim())
          ? 'link'
          : null;
  const errorOf = (field: 'email' | 'phone' | 'link') => (wrongAt === field ? problem : null);
  const update = (next: { email?: string; phone?: string; link?: string }) => {
    const now = { email, phone, link, ...next };
    setEmail(now.email);
    setPhone(now.phone);
    setLink(now.link);
    const [mail, number, web] = [now.email.trim(), now.phone.trim(), now.link.trim()];
    const bad =
      (mail && wrong('email', mail)) ||
      (number && wrong('phone', number)) ||
      (web && !safeLink(web) ? 'Check the link.' : null);
    if (bad) return onDraft({ problem: bad });
    if (!mail && !number && !web) return onDraft(emptyDraft(tool));
    onDraft({
      edits: [
        {
          kind: 'contact',
          ...(mail ? { email: mail } : {}),
          ...(number ? { phone: number } : {}),
          ...(web ? { links: [...contact.links.filter(Boolean), web].slice(0, MAX_LINKS) } : {}),
        },
      ],
    });
  };
  return (
    <div className={styles.tool}>
      {tool.fields.includes('email') ? (
        <>
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={255}
            value={email}
            error={errorOf('email')}
            onChange={(event) => update({ email: event.target.value })}
          />
          {ownEmail !== contact.email && email !== ownEmail ? (
            <Button size="sm" className={styles.own} onClick={() => update({ email: ownEmail })}>
              <Icon name="plus" size="sm" />
              <span>Use {ownEmail}</span>
            </Button>
          ) : null}
        </>
      ) : null}
      {tool.fields.includes('phone') ? (
        <Field
          label="Phone"
          name="phone"
          type="tel"
          autoComplete="tel"
          maxLength={20}
          value={phone}
          error={errorOf('phone')}
          onChange={(event) => update({ phone: event.target.value })}
        />
      ) : null}
      {tool.fields.includes('link') ? (
        <Field
          label={tool.linkLabel ?? 'Link'}
          name="link"
          inputMode="url"
          autoCapitalize="none"
          maxLength={200}
          value={link}
          error={errorOf('link')}
          onChange={(event) => update({ link: event.target.value })}
        />
      ) : null}
      <Problem text={wrongAt ? null : problem} />
    </div>
  );
}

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

export function DatesTool({ tool, input, problem, onDraft }: ToolProps<'dates'>) {
  const job = input.source.experience[tool.job];
  const key = jobKeys(input.source.experience)[tool.job]?.key ?? '';
  const from: Dates = {
    startYear: job?.startYear ?? null,
    startMonth: job?.startMonth ?? null,
    endYear: job?.endYear ?? null,
    endMonth: job?.endMonth ?? null,
    isCurrent: job?.isCurrent ?? false,
  };
  const [dates, setDates] = useState(from);
  const update = (change: Partial<Dates>) => {
    const next = { ...dates, ...change };
    if (next.isCurrent) Object.assign(next, { endYear: null, endMonth: null });
    setDates(next);
    const count = (y: number | null, m: number | null) => (y === null ? null : y * 12 + (m ?? 1));
    const start = count(next.startYear, next.startMonth);
    const end = count(next.endYear, next.endMonth);
    if (start === null) return onDraft({ problem: 'Add the year it began.' });
    if (end === null && !next.isCurrent) {
      return onDraft({ problem: 'Add when it ended, or say you still work here.' });
    }
    if (end !== null && end < start) return onDraft({ problem: 'It ends before it starts.' });
    onDraft({ edits: [{ kind: 'dates', job: key, from, to: next }] });
  };
  const last = input.today.getFullYear();
  const years = Array.from({ length: 50 }, (_, index) => last - index);
  const pair = (label: string, side: 'start' | 'end') => (
    <fieldset className={styles.when} disabled={side === 'end' && dates.isCurrent}>
      <legend>{label}</legend>
      <SelectField
        label={`${label}: month`}
        hideLabel
        name={`${side}Month`}
        value={dates[`${side}Month`] ?? ''}
        onChange={(event) => update({ [`${side}Month`]: Number(event.target.value) || null })}
      >
        <option value="">Month</option>
        {MONTHS.map((name, index) => (
          <option key={name} value={index + 1}>
            {name}
          </option>
        ))}
      </SelectField>
      <SelectField
        label={`${label}: year`}
        hideLabel
        name={`${side}Year`}
        value={dates[`${side}Year`] ?? ''}
        onChange={(event) => update({ [`${side}Year`]: Number(event.target.value) || null })}
      >
        <option value="">Year</option>
        {years.map((year) => (
          <option key={year}>{year}</option>
        ))}
      </SelectField>
    </fieldset>
  );
  return (
    <div className={styles.tool}>
      {pair('Started', 'start')}
      {pair('Ended', 'end')}
      <label className={styles.tick}>
        <input
          type="checkbox"
          checked={dates.isCurrent}
          onChange={(event) => update({ isCurrent: event.target.checked })}
        />
        <span>I still work here</span>
      </label>
      <Problem text={problem} />
    </div>
  );
}

const MOST_SHOWN = 6;

export function HideTool({ tool, problem, onDraft }: ToolProps<'hide'>) {
  const [picked, setPicked] = useState<string[]>([]);
  const [isAll, setAll] = useState(false);
  const isOneJob = tool.lines.every((line) => line.from === tool.lines[0]?.from);
  const shown = isAll ? tool.lines : tool.lines.slice(0, MOST_SHOWN);
  return (
    <div className={styles.tool}>
      <fieldset className={styles.hide}>
        <legend>What you hide stays on your profile</legend>
        {shown.map((line) => (
          <label key={line.key} className={styles.tick}>
            <input
              type="checkbox"
              checked={picked.includes(line.key)}
              onChange={() => {
                const next = toggled(picked, line.key);
                setPicked(next);
                onDraft(
                  next.length > 0
                    ? { edits: [{ kind: 'hide', lines: next, isHidden: true }] }
                    : emptyDraft(tool),
                );
              }}
            />
            <span>
              {line.text}
              {isOneJob ? null : <small>{line.from}</small>}
            </span>
          </label>
        ))}
      </fieldset>
      {tool.lines.length > shown.length ? (
        <Button variant="ghost" size="sm" className={styles.start} onClick={() => setAll(true)}>
          Show {tool.lines.length - shown.length} more
        </Button>
      ) : null}
      <Problem text={problem} />
    </div>
  );
}

const REASONS: { label: string; title: string; company: string }[] = [
  { label: 'Studied', title: 'Career break', company: 'Full time study' },
  { label: 'Family', title: 'Career break', company: 'Caring for family' },
  { label: 'Health', title: 'Career break', company: 'Health' },
  { label: 'Exams', title: 'Career break', company: 'Preparing for exams' },
  { label: 'Freelance work', title: 'Freelance work', company: 'Self employed' },
];
const inWords = ({ year, month }: YearMonth) =>
  `${(MONTHS[month - 1] as string).slice(0, 3)} ${year}`;

export function GapTool({ tool, problem, onDraft }: ToolProps<'gap'>) {
  const [reason, setReason] = useState<string | null>(null);
  const [own, setOwn] = useState('');
  const pick = (label: string | null, text: string) => {
    setReason(label);
    setOwn(text);
    const chosen = REASONS.find((one) => one.label === label);
    const company = chosen?.company ?? text.trim();
    if (!company) return onDraft(emptyDraft(tool));
    onDraft({
      edits: [
        {
          kind: 'addJob',
          at: tool.at,
          title: chosen?.title ?? 'Career break',
          company,
          dates: {
            startYear: tool.start.year,
            startMonth: tool.start.month,
            endYear: tool.end.year,
            endMonth: tool.end.month,
            isCurrent: false,
          },
        },
      ],
    });
  };
  const chosen = REASONS.find((one) => one.label === reason);
  const company = chosen?.company ?? own.trim();
  return (
    <div className={styles.tool}>
      <fieldset className={styles.chips}>
        <legend>What were you doing?</legend>
        {REASONS.map(({ label }) => (
          <label key={label}>
            <input
              type="radio"
              name="reason"
              checked={reason === label}
              onChange={() => pick(label, '')}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <Field
        label="Or in your words"
        name="own-reason"
        maxLength={120}
        autoComplete="off"
        value={own}
        onChange={(event) => pick(null, event.target.value)}
      />
      {company ? (
        <p className={styles.sentence} data-testid="review-sentence">
          <b>{chosen?.title ?? 'Career break'}</b>, {company}, {inWords(tool.start)} to{' '}
          {inWords(tool.end)}
        </p>
      ) : null}
      <Problem text={problem} />
    </div>
  );
}

export function Problem({ text, id }: { text: string | null; id?: string }) {
  return text ? (
    <p role="alert" id={id} className={styles.problem}>
      {text}
    </p>
  ) : null;
}

/** The form a finding needs, or null when it is answered by a sentence. */
export function ToolForm({
  tool,
  ...rest
}: Omit<ToolProps<Tool['kind']>, 'tool'> & { tool: Tool }) {
  switch (tool.kind) {
    case 'skills':
      return <SkillsTool tool={tool} {...rest} />;
    case 'contact':
      return <ContactTool tool={tool} {...rest} />;
    case 'dates':
      return <DatesTool tool={tool} {...rest} />;
    case 'hide':
      return <HideTool tool={tool} {...rest} />;
    case 'gap':
      return <GapTool tool={tool} {...rest} />;
    default:
      return null;
  }
}
