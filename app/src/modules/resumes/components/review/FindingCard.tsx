'use client';

import { useEffect, useId, useRef, useState, type FormEvent, type Ref } from 'react';
import { Button, ButtonLink, Icon, TextAreaField } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { blankProblem, sentenceOf, wordsEdit, type Values } from '../../review/change';
import type { ReviewInput } from '../../review/engine';
import { GROUP_LABEL, isBlank, type Edit, type Finding, type Option } from '../../review/types';
import styles from './review.module.css';
import { Sentence } from './Sentence';
import { emptyDraft, Problem, toolAction, ToolForm, type Draft } from './Tools';

/**
 * One thing to improve and the ways to do it. What is picked or typed is handed up as it
 * changes, so that the resume beside it shows the new words before they are saved.
 */
export function FindingCard({
  finding,
  input,
  position,
  count,
  isBusy,
  error,
  ownEmail,
  titleRef,
  onPreview,
  onApply,
  onAside,
  onStep,
}: {
  finding: Finding;
  input: ReviewInput;
  position: number;
  count: number;
  isBusy: boolean;
  /** What went wrong with the last try to save. */
  error: string | null;
  ownEmail: string;
  titleRef: Ref<HTMLHeadingElement>;
  onPreview: (edits: Edit[] | null) => void;
  onApply: (edits: Edit[]) => void;
  onAside: () => void;
  onStep: (by: 1 | -1) => void;
}) {
  const id = useId();
  const [isWithout, setWithout] = useState(false);
  const [isWriting, setWriting] = useState(false);
  const [words, setWords] = useState('');
  const [chosen, setChosen] = useState(0);
  const [values, setValues] = useState<Values>({});
  const [draft, setDraft] = useState<Draft | null>(null);
  const [problem, setProblem] = useState<{ id: string | null; text: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);

  const { tool } = finding;
  const options = isWithout ? (finding.withoutNumber ?? []) : finding.options;
  const option = options[chosen] ?? options[0];
  /** A form of its own, beside or instead of sentences. */
  const isForm = tool !== undefined && tool.kind !== 'write' && tool.kind !== 'go';
  const isUsingForm = isForm && (options.length === 0 || draft !== null);
  const isAdding = finding.place.kind === 'job';
  const limit = finding.canEdit;

  const editsOf = (picked: Option, typed: Values): Edit[] =>
    picked.edits ?? wordsEdit(input, finding, sentenceOf(picked.parts ?? [], typed), picked.then);
  const show = (picked: Option | undefined, typed: Values) =>
    onPreview(picked ? editsOf(picked, typed) : null);

  function pick(index: number, from = options) {
    setChosen(index);
    setDraft(null);
    setProblem(null);
    show(from[index], values);
  }
  function type(blank: string, value: string) {
    const next = { ...values, [blank]: value };
    setValues(next);
    if (problem) setProblem(null);
    show(option, next);
  }
  function toggleNumber() {
    const next = !isWithout;
    setWithout(next);
    setValues({});
    setChosen(0);
    setProblem(null);
    onPreview(null);
    requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('p input')?.focus());
  }
  function write() {
    // Start from what is on the resume; for an empty place, from nothing.
    setWords(
      finding.place.kind === 'summary' ? (input.source.summary ?? '') : (finding.quote ?? ''),
    );
    setProblem(null);
    setWriting(true);
    onPreview(null);
  }
  function stopWriting() {
    setWriting(false);
    setProblem(null);
    onPreview(null);
    requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[data-write]')?.focus());
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (isBusy) return;
    if (isWriting) {
      const text = words.trim();
      if (!text) return setProblem({ id: 'words', text: 'Write something first.' });
      if (text === finding.quote) {
        return setProblem({ id: 'words', text: 'These are the words you had.' });
      }
      return onApply(wordsEdit(input, finding, text));
    }
    if (isUsingForm && tool) {
      const now = draft ?? emptyDraft(tool);
      if ('problem' in now) return setProblem({ id: null, text: now.problem });
      return onApply(now.edits);
    }
    if (!option) return;
    const missing = blankProblem(option, values);
    if (missing) {
      setProblem(missing);
      form.current?.querySelector<HTMLElement>(`[name="blank-${missing.id}"]`)?.focus();
      return;
    }
    onApply(editsOf(option, values));
  }

  const hints = option?.parts?.filter(isBlank).filter((blank) => blank.hint) ?? [];
  const canDo = isWriting || options.length > 0 || isForm;
  const isWordless = option?.edits !== undefined;
  const primary = isWriting
    ? 'Put it on my resume'
    : isUsingForm && tool
      ? toolAction(tool, finding)
      : isWordless && option
        ? option.label
        : 'Put it on my resume';
  const alert = problem?.text ?? error;
  // On a phone the bar with the button covers the end of a form: what is wrong comes into view.
  useEffect(() => {
    if (!problem && !error) return;
    form.current
      ?.querySelector('[role="alert"], [aria-invalid="true"]')
      ?.scrollIntoView({ block: 'center' });
  }, [problem, error]);
  const arrow = (by: 1 | -1) => (
    <Button
      variant="ghost"
      iconOnly
      className={styles.arrow}
      aria-label={by === 1 ? 'Next' : 'Previous'}
      title={by === 1 ? 'Next' : 'Previous'}
      disabled={count < 2}
      onClick={() => onStep(by)}
    >
      <Icon name={by === 1 ? 'next' : 'back'} />
    </Button>
  );

  return (
    <form
      ref={form}
      className={styles.card}
      onSubmit={submit}
      noValidate
      aria-labelledby={`${id}t`}
      data-testid="review-finding"
      data-check={finding.check}
    >
      <div className={styles.cardTop}>
        <span className={styles.group}>{GROUP_LABEL[finding.group]}</span>
        <div className={styles.steps}>
          {arrow(-1)}
          <span data-testid="review-position">
            {position} of {count}
          </span>
          {arrow(1)}
        </div>
      </div>

      <div className={styles.ask}>
        <h2 id={`${id}t`} ref={titleRef} tabIndex={-1}>
          {finding.title}
        </h2>
        <p>{finding.why}</p>
      </div>

      {/* A job or a gap is named: "this job" says nothing on a phone, where the resume is away. */}
      {!finding.quote && (finding.place.kind === 'job' || finding.place.kind === 'gap') ? (
        <p className={styles.where}>
          <Icon name={finding.place.kind === 'gap' ? 'calendar' : 'briefcase'} size="sm" />
          {finding.where}
        </p>
      ) : null}

      {finding.quote && !isWriting ? (
        <figure className={styles.quote}>
          <figcaption>{finding.where}</figcaption>
          <blockquote>
            <Marked text={finding.quote} mark={finding.mark} />
          </blockquote>
        </figure>
      ) : null}

      {isWriting ? (
        <div className={styles.tool}>
          <TextAreaField
            label={isAdding ? 'Your line' : 'Your words'}
            name="words"
            data-autofocus
            autoFocus
            maxLength={limit ?? undefined}
            value={words}
            error={alert}
            hint={<Count text={words} isLine={limit === 600} />}
            onChange={(event) => {
              setWords(event.target.value);
              setProblem(null);
              onPreview(
                event.target.value.trim()
                  ? wordsEdit(input, finding, event.target.value.trim())
                  : null,
              );
            }}
          />
        </div>
      ) : (
        <>
          {options.length > 1 || (options.length > 0 && !isWordless) ? (
            <div className={styles.build}>
              {options.length > 1 ? (
                <fieldset className={styles.chips}>
                  <legend className="visually-hidden">Ways to do it</legend>
                  {options.map((one, index) => (
                    <label key={one.id}>
                      <input
                        type="radio"
                        name="way"
                        checked={!isUsingForm && one === option}
                        onChange={() => pick(index)}
                      />
                      <span>{one.label}</span>
                    </label>
                  ))}
                </fieldset>
              ) : null}
              {option && !isUsingForm ? (
                <div className={styles.new} data-gone={isWordless || undefined}>
                  {option.parts ? (
                    <>
                      <Sentence
                        parts={option.parts}
                        values={values}
                        problem={problem?.id ?? null}
                        problemId={`${id}p`}
                        onChange={type}
                      />
                      {option.then ? <p className={styles.sentence}>{option.then}</p> : null}
                    </>
                  ) : (
                    <p className={styles.gone}>
                      {finding.quote ? 'This line comes off your resume.' : 'One press does it.'}
                    </p>
                  )}
                  {option.note ? <p className={styles.note}>{option.note}</p> : null}
                  {hints.length > 0 ? (
                    <p className={styles.note}>
                      For example: {hints.map((blank) => blank.hint).join('; ')}
                    </p>
                  ) : null}
                  <Problem text={alert} id={`${id}p`} />
                </div>
              ) : null}
              {finding.withoutNumber?.length ? (
                <button type="button" className={styles.link} onClick={toggleNumber}>
                  {isWithout ? 'I do have a number' : 'I don’t have a number'}
                </button>
              ) : null}
            </div>
          ) : null}
          {isForm && tool ? (
            <ToolForm
              tool={tool}
              input={input}
              ownEmail={ownEmail}
              problem={isUsingForm ? alert : null}
              onDraft={(next) => {
                setDraft(next);
                setProblem(null);
                onPreview('edits' in next ? next.edits : null);
              }}
            />
          ) : null}
          {options.length === 1 && isWordless && !isForm ? <Problem text={alert} /> : null}
        </>
      )}

      <div className={styles.actions}>
        {/* On a phone the arrows are down here, under the thumb. Only one pair is ever shown. */}
        <span className={styles.thumb}>{arrow(-1)}</span>
        {tool?.kind === 'go' ? (
          <ButtonLink variant="primary" href={tool.href}>
            {tool.label}
          </ButtonLink>
        ) : canDo ? (
          <Button type="submit" variant="primary" busy={isBusy}>
            {primary}
          </Button>
        ) : (
          <Button variant="primary" onClick={write}>
            Edit it myself
          </Button>
        )}
        <span className={styles.thumb}>{arrow(1)}</span>
      </div>
      <div className={styles.others}>
        {isWriting && (options.length > 0 || isForm) ? (
          <Button variant="quiet" onClick={stopWriting}>
            Back to the choices
          </Button>
        ) : limit !== null && canDo && !isWriting ? (
          <Button variant="quiet" data-write onClick={write}>
            {isAdding || !finding.quote ? 'Write it myself' : 'Edit it myself'}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          aria-disabled={isBusy || undefined}
          onClick={isBusy ? undefined : onAside}
        >
          <span className={phone.wide}>Leave it as it is</span>
          <span className={phone.phone}>Skip</span>
        </Button>
      </div>
    </form>
  );
}

function Marked({ text, mark }: { text: string; mark?: [number, number] }) {
  if (!mark) return text;
  return (
    <>
      {text.slice(0, mark[0])}
      <mark>{text.slice(...mark)}</mark>
      {text.slice(mark[1])}
    </>
  );
}

/** How long it is, in words that help: letters alone tell nobody anything. */
function Count({ text, isLine }: { text: string; isLine: boolean }) {
  const n = text.trim() === '' ? 0 : text.trim().split(/\s+/).length;
  const most = isLine ? 34 : 90;
  return (
    <span data-testid="review-count">
      {n} {n === 1 ? 'word' : 'words'}
      {n > most
        ? `, best under ${most}`
        : isLine && n > 0 && n < 4
          ? ', a little more would help'
          : ''}
    </span>
  );
}
