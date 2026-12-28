import Link from 'next/link';
import { Icon, type IconName } from '@/components/ui';
import styles from './intake.module.css';

/** Another way to start a profile: one tile that leads to its own screen. */
export function WayIn({
  href,
  icon,
  title,
  about,
}: {
  href: string;
  icon: IconName;
  title: string;
  about: string;
}) {
  return (
    <Link href={href} className={styles.way}>
      <Icon name={icon} />
      <span>
        <b>{title}</b>
        <small>{about}</small>
      </span>
    </Link>
  );
}
