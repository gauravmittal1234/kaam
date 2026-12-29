'use client';

import { Button, ButtonLink, Card, EmptyState, Icon, useToast } from '@/components/ui';
import { useListedDrafts } from '@/lib/kept-draft';
import { formatDayTime } from '../format';
import { isRoleDraft, readTypedRole, roleDraftHref } from '../role-draft';
import styles from './roles.module.css';

/** Roles somebody began and has not posted, in this browser. Nothing at all when there are none. */
export function RoleDrafts({
  person,
  isMain = false,
}: {
  person: number;
  /** Nothing is posted yet: going on with the draft is the one thing to do. */
  isMain?: boolean;
}) {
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
          {drafts.map(({ name, at, value, remove }, index) => {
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
                  <ButtonLink
                    variant={isMain && index === 0 ? 'primary' : 'outline'}
                    href={roleDraftHref(name)}
                    aria-label={`Continue: ${title}`}
                  >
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

/** The way to a first role. With one half written, that one goes first and this steps back. */
export function PostFirstRole({ person }: { person: number }) {
  const hasDraft = useListedDrafts(person, isRoleDraft, readTypedRole).length > 0;
  return (
    <ButtonLink href="/hiring/roles/new" variant={hasDraft ? 'outline' : 'primary'}>
      <Icon name="plus" size="sm" />
      {hasDraft ? 'Start another role' : 'Post a role'}
    </ButtonLink>
  );
}

/** The roles page before the first one is posted. */
export function NoRoles({ person }: { person: number }) {
  const hasDraft = useListedDrafts(person, isRoleDraft, readTypedRole).length > 0;
  return hasDraft ? (
    <>
      <RoleDrafts person={person} isMain />
      <div>
        <PostFirstRole person={person} />
      </div>
    </>
  ) : (
    <Card>
      <EmptyState
        art="hiring"
        icon="briefcase"
        title="No roles yet"
        tall
        action={<PostFirstRole person={person} />}
      >
        Say what you need. Candidates it fits see it in their jobs.
      </EmptyState>
    </Card>
  );
}
