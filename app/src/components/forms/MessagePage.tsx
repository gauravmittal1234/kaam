import type { ReactNode } from 'react';
import { StatusPage, type ArtName, type IconName } from '@/components/ui';

/** `StatusPage` under the name older screens use. */
export function MessagePage(props: {
  title: string;
  icon?: IconName;
  art?: ArtName;
  tone?: 'plain' | 'good';
  action?: ReactNode;
  other?: ReactNode;
  children: ReactNode;
}) {
  return <StatusPage {...props} />;
}
