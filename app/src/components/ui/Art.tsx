import applications from './art/applications.webp';
import groups from './art/groups.webp';
import hiring from './art/hiring.webp';
import interview from './art/interview.webp';
import jobs from './art/jobs.webp';
import messages from './art/messages.webp';
import nothing from './art/nothing.webp';
import offer from './art/offer.webp';
import resume from './art/resume.webp';
import welcome from './art/welcome.webp';
import styles from './Art.module.css';

const ART = {
  applications,
  groups,
  hiring,
  interview,
  jobs,
  messages,
  nothing,
  offer,
  resume,
  welcome,
} as const;
export type ArtName = keyof typeof ART;

/** One of the drawn pictures. It says nothing the words beside it do not, so it has no text. */
export function Art({ name, size = 'md' }: { name: ArtName; size?: 'md' | 'lg' }) {
  const file = ART[name];
  return (
    // Small files of our own that never change: the image service would add only its inline style.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={file.src}
      width={file.width}
      height={file.height}
      alt=""
      decoding="async"
      className={styles.art}
      data-size={size}
    />
  );
}
