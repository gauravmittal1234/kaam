import { Card, CardBody, Skeleton, Stack } from '@/components/ui';

/** Shown inside the shell while a screen is loading: a title, then a list. */
export default function Loading() {
  return (
    <Stack>
      <p className="visually-hidden" role="status">
        Loading…
      </p>
      <Skeleton lines={1} />
      <Card>
        <CardBody>
          <Skeleton lines={2} />
          <Skeleton lines={3} />
          <Skeleton lines={3} />
        </CardBody>
      </Card>
    </Stack>
  );
}
