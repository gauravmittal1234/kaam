import Link from 'next/link';
import { listLinkedIds } from '../linked';
import styles from './company-link.module.css';

/** The name of a company, leading to its page where it has one. */
export async function CompanyLink({ id, name }: { id: number | null; name: string }) {
  if (id === null || !(await listLinkedIds()).has(id)) return name;
  return (
    <Link href={`/companies/${id}`} className={styles.link}>
      {name}
    </Link>
  );
}
