'use client';

import { useEffect } from 'react';
import { sawFollowedAction } from '@/app/actions/jobs';
import { reach } from '@/components/forms';

/** Its jobs are in front of them: Home no longer calls them new. */
export function SawFollowed({ companyId }: { companyId: number | null }) {
  useEffect(() => {
    void reach(() => sawFollowedAction(companyId));
  }, [companyId]);
  return null;
}
