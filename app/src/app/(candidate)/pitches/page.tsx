import { redirect } from 'next/navigation';

/** The list of pitches is part of Applications now. This keeps the old address working. */
export default function PitchesPage() {
  redirect('/tracker');
}
