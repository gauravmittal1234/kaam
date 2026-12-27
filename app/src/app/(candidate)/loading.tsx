import { RowSkeleton, Skeleton, Stack } from '@/components/ui';

/** Shown inside the shell while a screen is loading: a title, then the shape of a list. */
export default function Loading() {
  return (
    <Stack>
      <p className="visually-hidden" role="status">
        Loading…
      </p>
      <Skeleton lines={1} />
      <RowSkeleton rows={6} />
    </Stack>
  );
}
