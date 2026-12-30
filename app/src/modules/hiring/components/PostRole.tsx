import { ButtonLink, Icon } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';

/** The way to a new role, beside the title of a page: a button with words, and in the top bar of a phone a plus. */
export function PostRole({ variant }: { variant?: 'primary' }) {
  return (
    <span data-tucked className={phone.icon}>
      <ButtonLink href="/hiring/roles/new" variant={variant} aria-label="Post a role">
        <Icon name="plus" size="sm" />
        <span className={phone.wide}>Post a role</span>
      </ButtonLink>
    </span>
  );
}
