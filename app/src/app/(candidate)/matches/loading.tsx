import { JobCardSkeleton } from '@/components/job-card';

/** While the jobs are on their way: the shape of the cards, and the word for it. */
export default function Loading() {
  return (
    <>
      <p className="visually-hidden" role="status">
        Loading…
      </p>
      <JobCardSkeleton />
    </>
  );
}
