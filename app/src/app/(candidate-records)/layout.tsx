import type { ReactNode } from 'react';
import { CandidateFrame } from '@/components/shell/CandidateFrame';
import { RecordingSign } from '@/app/(candidate)/RecordingSign';

/**
 * Candidate screens for one record of the caller's own, which must answer a real 404 for
 * anyone else's. This group deliberately has no `loading.tsx`: once a loading state has
 * been sent the status is fixed at 200, and "not found" could only happen in the browser.
 */
export default function CandidateRecordLayout({ children }: { children: ReactNode }) {
  return (
    <CandidateFrame>
      {children}
      <RecordingSign />
    </CandidateFrame>
  );
}
