import { Card, CardBody, Skeleton } from '@/components/ui';

/** Shown inside the shell while a screen is loading: the shape of a list, and the word for it. */
export default function Loading() {
  return (
    <>
      <p className="visually-hidden" role="status">
        Loading…
      </p>
      <Card>
        <CardBody>
          <Skeleton lines={2} />
          <Skeleton lines={3} />
          <Skeleton lines={3} />
        </CardBody>
      </Card>
    </>
  );
}
