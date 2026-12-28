import { ProgressStrip } from '@/components/ui';
import { CANDIDATE_STEPS, SET_UP_STEP } from '@/modules/guide/types';

/** Where setting up stands on the path that Home shows. `part`: how far into the step, 0 to 1. */
export function SetupStep({ step, part = 1 }: { step: keyof typeof SET_UP_STEP; part?: number }) {
  const { at, name } = SET_UP_STEP[step];
  return (
    <ProgressStrip
      label={`Step ${at} of ${CANDIDATE_STEPS}: ${name}`}
      value={at - 1 + part}
      of={CANDIDATE_STEPS}
      isLabelShown
    />
  );
}
