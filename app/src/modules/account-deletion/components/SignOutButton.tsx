'use client';

import { signOutAction } from '@/app/actions/auth';
import { Button } from '@/components/ui';
import { forgetUnsaved } from '@/components/forms/unsaved';

export function SignOutButton() {
  return (
    <form action={signOutAction} onSubmit={forgetUnsaved}>
      <Button type="submit">Sign out</Button>
    </form>
  );
}
