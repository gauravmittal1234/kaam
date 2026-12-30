import { Badge } from '@/components/ui';
import type { PointInput, TranscriptEntry } from '@/modules/notetaker';
import { Points, TimeLine } from './NotetakerViews';
import { Transcript } from './Transcript';
import phone from '@/components/ui/phone.module.css';
import styles from './notetaker.module.css';

const at = (minutes: number, seconds: number) => (minutes * 60 + seconds) * 1000;
const said = (speaker: 'You' | 'Others', atMs: number, text: string): TranscriptEntry => ({
  type: 'turn',
  speaker,
  atMs,
  text,
  mark: null,
});

/** An example, and labelled so on screen. It is drawn by the same parts as a real one. */
const TRANSCRIPT: TranscriptEntry[] = [
  said('Others', at(4, 10), 'Tell me about a launch that did not go to plan.'),
  said(
    'You',
    at(4, 22),
    'Our new price page went out, and sign-ups fell. I had not tested it with small shops.',
  ),
  said('You', at(5, 2), 'We put the old page back, spoke to twelve shops and tried again.'),
  said('Others', at(19, 40), 'The team is six people. They ship every week.'),
  said('Others', at(28, 30), 'Next is a case round on Friday. We will send the brief tomorrow.'),
];
const POINTS: PointInput[] = [
  {
    kind: 'question',
    text: 'A launch that did not go to plan',
    quote: 'Tell me about a launch that did not go to plan.',
    quoteAtMs: at(4, 10),
    answer: {
      text: 'The price page that lost sign-ups, and the twelve shops you spoke to before trying again.',
      quote: 'We put the old page back, spoke to twelve shops and tried again.',
      atMs: at(5, 2),
    },
  },
  {
    kind: 'team',
    text: 'Six people, shipping every week',
    quote: 'The team is six people. They ship every week.',
    quoteAtMs: at(19, 40),
    answer: null,
  },
  {
    kind: 'next_step',
    text: 'Case round on Friday. The brief comes tomorrow',
    quote: 'Next is a case round on Friday.',
    quoteAtMs: at(28, 30),
    answer: null,
  },
];
const of = (kind: PointInput['kind']) => POINTS.filter((point) => point.kind === kind);

/** What a finished note looks like, before there is one. The times in it work. */
export function SampleNote() {
  return (
    <section className={styles.sample} aria-labelledby="sample-title">
      <header>
        <Badge tone="indigo">Example</Badge>
        <h2 id="sample-title">Product manager, first interview</h2>
        <p className={styles.small}>What you get after an interview.</p>
      </header>
      <TimeLine points={POINTS} transcript={TRANSCRIPT} lengthMs={at(32, 0)} />
      <div className={styles.sampleBody}>
        <div>
          <h3>What they asked</h3>
          <Points points={of('question')} transcript={TRANSCRIPT} />
          <h3 className={phone.wide}>Next steps</h3>
          <div className={phone.wide}>
            <Points points={of('next_step')} transcript={TRANSCRIPT} />
          </div>
        </div>
        <div className={styles.sampleWords}>
          <h3>Every word</h3>
          <Transcript entries={TRANSCRIPT} />
        </div>
      </div>
    </section>
  );
}
