import { datesText, getShownRate, HOW_IT_IS_COUNTED, rateText } from '@/modules/answers';
import { RateLine } from '@/modules/answers/components';

/** Whether this company answers people, as a fact. Nothing at all until enough people are in it. */
export async function WhoAnswers({ companyId }: { companyId: number }) {
  const rate = await getShownRate(companyId);
  if (!rate) return null;
  return <RateLine text={rateText(rate)} dates={datesText(rate)} how={HOW_IT_IS_COUNTED} />;
}
