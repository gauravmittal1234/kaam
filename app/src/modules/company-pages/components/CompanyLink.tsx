import Link from 'next/link';
import { shownName } from '@/lib/shown-name';
import { listLinkedIds } from '../linked';
import styles from './company-link.module.css';

/** The name of a company, leading to its page where it has one. */
export async function CompanyLink({ id, name }: { id: number | null; name: string }) {
  if (id === null || !(await listLinkedIds()).has(id)) return shownName(name);
  return (
    <Link href={`/companies/${id}`} className={styles.link}>
      {shownName(name)}
    </Link>
  );
}
