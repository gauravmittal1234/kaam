import { notFound } from 'next/navigation';

/** Any other address under /hiring: said inside the menu, so there is a way on. */
export default function NoSuchHiringPage() {
  notFound();
}
