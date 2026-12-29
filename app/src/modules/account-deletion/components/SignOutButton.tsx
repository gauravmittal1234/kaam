'use client';

import { signOutAction } from '@/app/actions/auth';
import { Button } from '@/components/ui';
import { forgetKeptDrafts } from '@/lib/kept-draft';

export function SignOutButton() {
  return (
    <form action={signOutAction} onSubmit={forgetKeptDrafts}>
      <Button type="submit">Sign out</Button>
    </form>
  );
}
