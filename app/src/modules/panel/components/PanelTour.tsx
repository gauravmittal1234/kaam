import type { StaticImageData } from 'next/image';
import { Card, Icon, type IconName } from '@/components/ui';
import answers from '../pictures/answers.png';
import job from '../pictures/job.png';
import person from '../pictures/person.png';
import post from '../pictures/post.png';
import styles from './panel.module.css';

/** The panel itself, taken from it by `e2e-extension/panel-pictures.spec.ts`. */
const Picture = ({ file, alt }: { file: StaticImageData; alt: string }) => (
  // Our own small files at the size they are shown: nothing for the image service to add.
  // eslint-disable-next-line @next/next/no-img-element
  <img src={file.src} width={file.width} height={file.height} alt={alt} loading="lazy" />
);

const SITES = ['Naukri', 'IIMJobs', 'LinkedIn', 'Indeed', 'Hirist', 'Instahyre', 'Career pages'];
const PROMISES: readonly (readonly [IconName, string])[] = [
  ['eye', 'It reads a page only when you press its icon there, and only that one page.'],
  ['lock', 'What it read stays in your browser unless it is a job, a hiring post or a profile.'],
  ['copy', 'It never sends, fills in or presses anything on a site. You copy, and you send.'],
];
const MORE = [
  {
    file: post,
    title: 'A post that says “we are hiring”',
    text: 'The opening and the person who wrote it are saved together, after you have checked both.',
    alt: 'The panel with an opening read from a post, and its author to save as hiring manager',
  },
  {
    file: person,
    title: 'The hiring manager',
    text: 'Put them on the job, set a day to get back to them, and copy a short note to send.',
    alt: 'The panel with a hiring manager on a job, a reminder and a note to copy',
  },
  {
    file: answers,
    title: 'The same questions on every form',
    text: 'Notice period, experience by skill, your resume. Press one to copy it.',
    alt: 'The panel with answers for application forms, each with a button to copy it',
  },
];

/** What the side panel does, shown with the panel itself. `isWithLinkedIn` says how it was built. */
export function PanelTour({ isWithLinkedIn }: { isWithLinkedIn: boolean }) {
  const sites = SITES.filter((site) => isWithLinkedIn || site !== 'LinkedIn');
  const more = MORE.filter(({ file }) => isWithLinkedIn || file !== post);
  return (
    <Card className={styles.tour}>
      <div className={styles.first}>
        <div className={styles.words}>
          <h2>Save a job from the page you are on</h2>
          <p>
            Press the Rolish icon on a job and see how it fits you, who you know there and whether
            you have been there before. Save it with one more press.
          </p>
          <ul className={styles.sites} aria-label="Where it works">
            {sites.map((site) => (
              <li key={site}>{site}</li>
            ))}
          </ul>
          <ul className={styles.promises} aria-label="What it does and does not do">
            {PROMISES.map(([icon, text]) => (
              <li key={icon}>
                <Icon name={icon} size="sm" />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <figure className={styles.stage}>
          <Picture
            file={job}
            alt="The panel beside a job at Razorpay: how it fits, and a button to save it"
          />
          <figcaption>Example profile</figcaption>
        </figure>
      </div>
      <ul className={styles.more}>
        {more.map(({ file, title, text, alt }) => (
          <li key={title}>
            <div className={styles.crop}>
              <Picture file={file} alt={alt} />
            </div>
            <h3>
              {title} <span>Example</span>
            </h3>
            <p>{text}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}
