'use client';

import { Button, ButtonLink, Card, Icon, useToast } from '@/components/ui';
import { useListedDrafts } from '@/lib/kept-draft';
import { formatDayTime } from '../format';
import { isRoleDraft, readTypedRole, roleDraftHref } from '../role-draft';
import styles from './roles.module.css';

/** Roles somebody began and has not posted, in this browser. Nothing at all when there are none. */
export function RoleDrafts({ person }: { person: number }) {
  const toast = useToast();
  const drafts = useListedDrafts(person, isRoleDraft, readTypedRole);
  if (drafts.length === 0) return null;
  return (
    <section className={styles.part} aria-labelledby="role-drafts" data-testid="role-drafts">
      <h2 id="role-drafts">
        {drafts.length === 1 ? 'Draft' : 'Drafts'} <span>{drafts.length}</span>
      </h2>
      <Card>
        <ul className={styles.drafts}>
          {drafts.map(({ name, at, value, remove }) => {
            const title = value.title.trim() || 'Role without a title';
            return (
              <li key={name}>
                <Icon name="file" />
                <div>
                  <h3>{title}</h3>
                  <p>
                    Not posted. Kept in this browser, last changed{' '}
                    <time dateTime={at.toISOString()}>{formatDayTime(at)}</time>
                  </p>
                </div>
                <div>
                  <ButtonLink href={roleDraftHref(name)} aria-label={`Continue: ${title}`}>
                    Continue
                  </ButtonLink>
                  <Button
                    variant="ghost"
                    aria-label={`Delete draft: ${title}`}
                    onClick={() => {
                      const putBack = remove();
                      toast('Draft deleted.', {
                        duration: 8000,
                        action: { label: 'Undo', onPress: putBack },
                      });
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}
