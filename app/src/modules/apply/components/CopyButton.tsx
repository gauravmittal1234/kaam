'use client';

import { useEffect, useState } from 'react';
import { Button, Icon } from '@/components/ui';

export function CopyButton({ text, what }: { text: string; what: string }) {
  const [said, setSaid] = useState<'copied' | 'failed' | null>(null);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), 2000);
    return () => clearTimeout(timer);
  }, [said]);
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-label={said === 'copied' ? `Copied: ${what}` : `Copy: ${what}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setSaid('copied');
        } catch {
          setSaid('failed');
        }
      }}
    >
      <Icon name={said === 'copied' ? 'check' : 'copy'} size="sm" />
      {said === 'copied' ? 'Copied' : said === 'failed' ? 'Copy by hand' : 'Copy'}
    </Button>
  );
}
