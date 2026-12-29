import { Icon } from '@/components/ui';
import { WENT_LABEL, type AskedThere } from '../types';
import styles from './debrief.module.css';

/** Made up, and said to be so. */
const ASKED: AskedThere[] = [
  { text: 'Walk me through your resume.', went: 'well' },
  { text: 'What did you ship last, and how did it do?', went: 'well' },
  { text: 'Why are you leaving?', went: 'fine' },
  { text: 'How would you price this?', went: 'badly' },
];
const MAIL = [
  'Hi,',
  'Thank you for taking the time to speak with me about the Senior Product Manager role.',
  'I enjoyed hearing about how the team tests with real merchants. As promised, here is what I will do next: send the pricing write-up.',
];

/** A whole note, for somebody who has none: what was asked, what was promised, and the mail. */
export function SampleDebrief() {
  return (
    <section className={styles.sample} aria-labelledby="sample-note">
      <header>
        <h2 id="sample-note">What ten minutes give you</h2>
        <span>Example, not yours</span>
      </header>
      <div>
        <ul>
          {ASKED.map((each) => (
            <li key={each.text}>
              <span>{each.text}</span>
              <b data-went={each.went}>{WENT_LABEL[each.went]}</b>
              {each.went === 'badly' ? (
                <small>
                  <Icon name="mic" size="sm" />
                  One press to practise it
                </small>
              ) : null}
            </li>
          ))}
          <li>
            <span>
              <Icon name="bell" size="sm" />
              You promised: send the pricing write-up
            </span>
            <b data-went="badly">Friday</b>
          </li>
        </ul>
        <div className={styles.letter}>
          {MAIL.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </div>
    </section>
  );
}
