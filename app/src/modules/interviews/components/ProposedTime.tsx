import { ButtonLink, Icon } from '@/components/ui';
import { writeDay } from '@/lib/india-time';
import type { ProposedTime as Facts } from '../proposal';
import { clockWords } from '../week';
import { AddOutsideInterview } from './InterviewForms';

/**
 * One line under a reply that proposes a time: it opens the interview form, filled in, for the
 * application the reply belongs to. Once that time is kept, it leads to the interview.
 */
export function ProposedTime({
  pitchId,
  facts,
  isKept,
}: {
  pitchId: number;
  facts: Facts;
  isKept: boolean;
}) {
  const [day = '', clock = ''] = facts.startsAt.split('T');
  const when = `${writeDay(day).replace(/ \d{4}$/, '')}, ${clockWords(clock)}`;
  return (
    <div data-testid="proposed-time">
      {isKept ? (
        <ButtonLink href={`/tracker/${pitchId}`} size="sm" variant="ghost">
          <Icon name="check" size="sm" />
          {`Added: ${when}`}
        </ButtonLink>
      ) : (
        <AddOutsideInterview pitchId={pitchId} facts={facts} label={`Add ${when}`} />
      )}
    </div>
  );
}
