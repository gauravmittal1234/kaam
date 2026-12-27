'use client';

import { ScreenError } from '@/components/shell/ScreenError';

export default function GroupError({ reset }: { error: Error; reset: () => void }) {
  return <ScreenError reset={reset} homeHref="/hiring" />;
}
