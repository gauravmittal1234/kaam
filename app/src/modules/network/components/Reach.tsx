import { CompanyMark, Icon } from '@/components/ui';
import styles from './network.module.css';

/**
 * Before there is anyone: the companies that already fit, each with an empty seat beside it. The
 * companies are the candidate's own matches, so nothing in the picture is made up.
 */
export function EmptySeats({
  companies,
}: {
  companies: { name: string; logo: string | null; title: string }[];
}) {
  return (
    <ul className={styles.seats} aria-label="Companies with a job that fits you">
      {companies.map((company) => (
        <li key={company.name}>
          <CompanyMark name={company.name} logo={company.logo} />
          <div>
            <strong>{company.name}</strong>
            <span>{company.title}</span>
          </div>
          <i aria-hidden="true">
            <Icon name="user" size="sm" />
          </i>
          <i aria-hidden="true">
            <Icon name="user" size="sm" />
          </i>
        </li>
      ))}
    </ul>
  );
}
