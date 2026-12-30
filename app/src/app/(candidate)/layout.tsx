import type { ReactNode } from 'react';
import { CandidateFrame } from '@/components/shell/CandidateFrame';
import { RecordingSign } from '@/app/(candidate)/RecordingSign';

/** Every candidate screen: signed in, and a candidate. */
export default function CandidateLayout({ children }: { children: ReactNode }) {
  return (
    <CandidateFrame>
      {children}
      <RecordingSign />
    </CandidateFrame>
  );
}
