import { Badge, Card, CardHeader, CompanyMark, Money } from '@/components/ui';
import { descriptionBlocks } from '@/lib/description-blocks';
import { engagementText } from '@/lib/engagement';
import type { MoneyRange } from '@/lib/rupees';
import { detectIndiaFit } from '@/modules/roles/location';
import styles from './role-form.module.css';
import type { TypedRole } from './RoleForm';

/** The place as the Jobs list will write it, read by the same rules. */
function placeOf({ location, workMode }: TypedRole): string {
  const { indiaFit, locations } = detectIndiaFit({
    locations: [location],
    countryCode: null,
    isRemote: workMode === 'remote',
  });
  if (indiaFit === 'elsewhere') return location.trim();
  const cities = locations.flatMap((place) => place.indiaCity ?? []).join(', ');
  if (indiaFit === 'remote_india')
    return cities ? `${cities} or remote in India` : 'Remote in India';
  if (cities) return cities;
  return indiaFit === 'remote_unclear' ? 'Remote, countries not stated' : 'India';
}

const LINES = 4;

/** The role as a candidate meets it in Jobs, from what is typed so far. */
export function RolePreview({
  typed,
  pay,
  company,
  logo,
  isNew,
}: {
  typed: TypedRole;
  /** Only figures that can be published. */
  pay: MoneyRange;
  company: { name: string; isReviewed: boolean };
  logo?: string | null;
  isNew: boolean;
}) {
  const months = Number(typed.contractMonths);
  const where = [
    typed.location.trim() ? placeOf(typed) : 'Place',
    engagementText(typed.engagement, months > 0 ? months : null),
    isNew ? 'Today' : null,
  ];
  const lines = descriptionBlocks(typed.description)
    .flatMap((block) =>
      block.kind === 'list' ? block.items.map((item) => `• ${item}`) : block.text,
    )
    .slice(0, LINES);
  return (
    <Card className={styles.preview} role="region" aria-label="Preview" data-testid="role-preview">
      <CardHeader title="How candidates see it" subtitle="It changes as you type." />
      <div className={styles.job}>
        <CompanyMark name={company.name} size="lg" logo={logo} />
        <div className={styles.jobMain}>
          <p className={styles.jobTitle} data-empty={!typed.title.trim() || undefined}>
            {typed.title.trim() || 'Role title'}
          </p>
          <p className={styles.jobCompany}>{company.name}</p>
          <p className={styles.jobMeta}>{where.filter(Boolean).join(' · ')}</p>
          <p className={styles.jobMeta}>
            {pay.min !== null || pay.max !== null ? (
              <span className={styles.jobPay}>
                <Money {...pay} />
              </span>
            ) : (
              'Pay not stated'
            )}
          </p>
          {company.isReviewed ? null : (
            <p className={styles.jobBadge}>
              <Badge tone="amber">Company not reviewed</Badge>
            </p>
          )}
        </div>
      </div>
      <div className={styles.opened}>
        <h3>When they open it</h3>
        {typed.skills.length > 0 ? (
          <ul aria-label="As candidates see them">
            {typed.skills.map((skill) => (
              <li key={skill}>{skill}</li>
            ))}
          </ul>
        ) : null}
        {/* Typed by a person: shown as text, never as markup. */}
        {lines.length > 0 ? (
          <div className={styles.lines}>
            {lines.map((line, index) => (
              <p key={index}>{line}</p>
            ))}
          </div>
        ) : (
          <p className={styles.waiting}>The first lines of your description show here.</p>
        )}
      </div>
    </Card>
  );
}
