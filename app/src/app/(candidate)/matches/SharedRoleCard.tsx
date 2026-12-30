import { BackLink, ButtonLink, Card, CompanyMark, DotLine, Stack } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import type { SharedRole } from '@/modules/hiring';
import { getMatchReadiness } from '@/modules/matching';
import { MatchesComputing } from '@/modules/matching/components';
import styles from './shared-role.module.css';

/**
 * A job somebody was sent the link of, while there is no match for it yet: what the company
 * published, and the one thing between them and applying.
 */
export async function SharedRoleCard({ userId, role }: { userId: number; role: SharedRole }) {
  const { status } = await getMatchReadiness(userId);
  const step = {
    no_profile: {
      text: 'To apply you need a profile. Add your resume, say what you are looking for, and you come back to this job.',
      action: { href: '/onboarding', label: 'Add your resume' },
    },
    no_preferences: {
      text: 'One step is left: say what you are looking for. Then you come back to this job.',
      action: { href: '/preferences', label: 'Say what you want' },
    },
  }[status as string];
  return (
    <Stack>
      <BackLink href="/matches" label="Jobs for you" />
      <Card data-testid="shared-role">
        <div className={styles.job}>
          <header>
            <CompanyMark name={role.companyName} size="lg" />
            <div>
              <h1>{role.title}</h1>
              <p>{shownName(role.companyName)}</p>
            </div>
          </header>
          <DotLine items={[role.place, role.work, role.pay ?? 'No pay given']} />
          {step ? (
            <div className={styles.step}>
              <p>{step.text}</p>
              <ButtonLink href={step.action.href} variant="primary">
                {step.action.label}
              </ButtonLink>
            </div>
          ) : (
            <p className={styles.step} role="status">
              Comparing this job with your profile. The whole job shows here in a moment.
              <MatchesComputing />
            </p>
          )}
        </div>
      </Card>
    </Stack>
  );
}
