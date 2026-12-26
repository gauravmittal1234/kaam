import type { ReactNode } from 'react';
import { Card, CardBody, CardHeader } from '@/components/ui';

export function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader level={1} title={title} />
      <CardBody>
        <p>{children}</p>
      </CardBody>
    </Card>
  );
}
