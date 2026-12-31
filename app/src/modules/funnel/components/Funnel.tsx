'use client';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { ButtonLink } from '@/components/ui';
import { aheadOf, edgeOf, fillOf, funnelPath, outlineOf, swollen, type Box } from '../shape';
import { currentStep, STEP_LABEL, STEPS, type Counts, type Step, type Target } from '../targets';
import { describeStep, type StepAction } from '../words';
import { useReveal, useTween } from './motion';
import styles from './funnel.module.css';

const BOX: Box = { width: 640, height: 160 };
const COLUMN = BOX.width / STEPS.length;
/** A mouse crossing a step on its way elsewhere does not choose it. */
const HOVER_MS = 90;
/** So far up is one pitch a week more. */
const PX_A_PITCH = 5;

export interface FunnelProps {
  counts: Counts;
  target: Target;
  /** Where a pace would take them. Drawn between their own part and the outline. */
  ahead?: Omit<Counts, 'replied'>;
  /** Null: no link is shown, because the button beside the funnel is the only thing to do. */
  actions: Record<Step, StepAction> | null;
  /** What the pace brings at each step, on its handle. Dragging one up or down moves the pace. */
  handles?: { labels: Omit<Record<Step, string>, 'replied'>; onDrag: (by: number) => void };
  /** Interviews and offers they added themselves: said in words, not counted. */
  outside?: { interviews: number; offers: number };
  /** Beside what one offer usually takes. Off: their own steps alone, at the full height. */
  isCompared?: boolean;
  step?: Step;
  onStep?: (step: Step) => void;
}

/**
 * Four steps in one tapering shape: the filled part is theirs, the outline is what one
 * offer usually takes. Each step is a button, and choosing one changes the words below.
 */
export function Funnel({
  counts,
  target,
  ahead,
  actions,
  handles,
  outside,
  isCompared = true,
  step,
  onStep,
}: FunnelProps) {
  const [own, setOwn] = useState<Step>(() => currentStep(counts));
  const chosen = step ?? own;
  const at = STEPS.indexOf(chosen);
  const id = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const hover = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { ref, phase } = useReveal<HTMLDivElement>();

  const outline = useTween(useMemo(() => swollen(outlineOf(target), at), [target, at]));
  const whole = isCompared ? target.applied : counts.applied;
  const fill = useTween(
    useMemo(() => swollen(fillOf(counts, { applied: whole }), at), [counts, whole, at]),
  );
  const next = useTween(
    useMemo(
      () => swollen(ahead ? aheadOf(ahead, counts, target) : [0, 0, 0, 0], at),
      [ahead, counts, target, at],
    ),
  );
  const paths = {
    outline: funnelPath(outline, BOX),
    ahead: funnelPath(next, BOX),
    fill: funnelPath(fill, BOX),
  };

  const choose = (to: Step) => {
    setOwn(to);
    onStep?.(to);
  };
  const stopHover = () => {
    if (hover.current) clearTimeout(hover.current);
  };
  useEffect(() => stopHover, []);
  const onEnter = (event: PointerEvent, to: Step) => {
    if (event.pointerType !== 'mouse') return;
    stopHover();
    hover.current = setTimeout(() => choose(to), HOVER_MS);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const to = {
      ArrowRight: at + 1,
      ArrowDown: at + 1,
      ArrowLeft: at - 1,
      ArrowUp: at - 1,
      Home: 0,
      End: STEPS.length - 1,
    }[event.key];
    const key = to === undefined ? undefined : STEPS[to];
    if (to === undefined) return;
    event.preventDefault();
    if (!key) return;
    choose(key);
    buttons.current[to]?.focus();
  };

  const about = (count: number) => (
    <>
      of{' '}
      <span className={styles.short} aria-hidden="true">
        ~
      </span>
      <span className={styles.long}>about </span>
      {count.toLocaleString('en-IN')}
    </>
  );
  const usual: Record<Step, ReactNode> = {
    applied: about(target.applied),
    replied: 'no target',
    interview: about(target.interview),
    offer: 'of 1',
  };
  const words = describeStep(chosen, counts, target, outside);
  const action = actions?.[chosen];

  return (
    <div className={styles.funnel} data-testid="funnel-shape">
      <div className={styles.stage} ref={ref} data-phase={phase}>
        <ul className={styles.steps} onKeyDown={onKeyDown}>
          {STEPS.map((item, index) => (
            <li key={item}>
              <button
                type="button"
                ref={(element) => {
                  buttons.current[index] = element;
                }}
                aria-pressed={item === chosen}
                data-testid={`funnel-step-${item}`}
                onClick={() => {
                  stopHover();
                  choose(item);
                }}
                onFocus={() => choose(item)}
                onPointerEnter={(event) => onEnter(event, item)}
                onPointerLeave={stopHover}
              >
                <span className={styles.label}>{STEP_LABEL[item]}</span>{' '}
                <span className={styles.count}>{counts[item].toLocaleString('en-IN')}</span>{' '}
                {isCompared ? <span className={styles.usual}>{usual[item]}</span> : null}
                {handles && item !== 'replied' ? (
                  <Handle
                    label={handles.labels[item]}
                    open={next[index] ?? 0}
                    onDrag={handles.onDrag}
                  />
                ) : null}
              </button>
            </li>
          ))}
        </ul>
        <div className={styles.shape} aria-hidden="true">
          <svg viewBox={`0 0 ${BOX.width} ${BOX.height}`} preserveAspectRatio="none">
            <clipPath id={`${id}at`}>
              <rect className={styles.window} x={at * COLUMN} width={COLUMN} height={BOX.height} />
            </clipPath>
            {isCompared ? (
              <>
                <path className={styles.outline} d={paths.outline} />
                <path className={styles.outlineOn} d={paths.outline} clipPath={`url(#${id}at)`} />
                {ahead ? <path className={styles.ahead} d={paths.ahead} /> : null}
                <path className={styles.edge} d={paths.outline} />
              </>
            ) : null}
          </svg>
          <svg
            className={styles.mine}
            viewBox={`0 0 ${BOX.width} ${BOX.height}`}
            preserveAspectRatio="none"
          >
            <path className={styles.fill} d={paths.fill} />
            <path className={styles.fillOn} d={paths.fill} clipPath={`url(#${id}at)`} />
          </svg>
        </div>
      </div>
      <div className={styles.detail} data-at={chosen} data-action={action ? true : undefined}>
        <div aria-live="polite" data-testid="funnel-detail">
          <p className={styles.detailTitle}>{words.title}</p>
          <p className={styles.detailAbout}>{words.about}</p>
        </div>
        {action ? (
          <ButtonLink href={action.href} data-testid="funnel-action">
            {action.label}
          </ButtonLink>
        ) : null}
      </div>
    </div>
  );
}

/**
 * On the edge of where the pace leads: hold it and pull. It is a part of the step's own button,
 * so a press that does not move chooses the step, wherever the handle stands. Only for a finger
 * or a mouse; the slider beside the drawing does the same for the keyboard and a screen reader.
 */
function Handle({
  label,
  open,
  onDrag,
}: {
  label: string;
  /** How open the shape is at this step, 0 to 1. */
  open: number;
  onDrag: (by: number) => void;
}) {
  const from = useRef<{ y: number; sent: number } | null>(null);
  const onMove = (event: PointerEvent) => {
    const start = from.current;
    if (!start) return;
    const pitches = Math.round((start.y - event.clientY) / PX_A_PITCH);
    if (pitches === start.sent) return;
    onDrag(pitches - start.sent);
    start.sent = pitches;
  };
  const stop = () => {
    from.current = null;
  };
  return (
    <svg className={styles.handles} aria-hidden="true" data-testid="funnel-handles">
      <svg
        y={`${50 - edgeOf(open) * 100}%`}
        className={styles.handle}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          from.current = { y: event.clientY, sent: 0 };
        }}
        onPointerMove={onMove}
        onPointerUp={stop}
        onPointerCancel={stop}
      >
        <rect className={styles.reach} x="0" y="-22" width="104" height="44" />
        <rect className={styles.pill} x="8" y="-14" width="92" height="28" rx="14" />
        <path className={styles.grip} d="M17 -2l3.5 -3.5l3.5 3.5M17 2l3.5 3.5l3.5 -3.5" />
        <text x="30" y="4.5">
          {label}
        </text>
      </svg>
    </svg>
  );
}
