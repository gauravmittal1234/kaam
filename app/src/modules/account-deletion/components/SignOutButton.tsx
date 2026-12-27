'use client';

import { signOutAction } from '@/app/actions/auth';
import { Button } from '@/components/ui';

export function SignOutButton() {
  return (
    <form action={signOutAction}>
      <Button type="submit">Sign out</Button>
    </form>
  );
}
