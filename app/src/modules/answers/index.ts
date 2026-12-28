/**
 * Who answers: how many people each company on Rolish answered, and how fast. Worked out
 * from the records each time, so there is nothing to keep, to erase or to go stale: a
 * candidate who deletes their account is out of every number at once.
 */
import { loadAllCases, loadCompanyCases, loadCompanyNames } from './queries';
import { isEnough, rateOf, type AnswerRate, type CaseRecord } from './rates';

export { GRACE_DAYS, isEnough, PEOPLE_NEEDED, WINDOW_DAYS, type AnswerRate } from './rates';
export { answeredText, datesText, daysText, HOW_IT_IS_COUNTED, rateText } from './words';

type Clock = { now?: Date };

/** For a candidate looking at a job there. Null below ten people: then nothing is said. */
export async function getShownRate(
  companyId: number,
  options: Clock = {},
): Promise<AnswerRate | null> {
  const rate = await getOwnRate(companyId, options);
  return isEnough(rate) ? rate : null;
}

/** For the company's own hiring team, and staff. The caller has checked whose company it is. */
export async function getOwnRate(
  companyId: number,
  options: Clock = {},
): Promise<AnswerRate | null> {
  return rateOf(await loadCompanyCases(companyId), options.now ?? new Date());
}

export interface CompanyRate extends AnswerRate {
  companyId: number;
  companyName: string;
  /** Candidates see it. */
  isShown: boolean;
}

/** For staff: every company with a case that counts, the most people first. */
export async function listRates(options: Clock = {}): Promise<CompanyRate[]> {
  const now = options.now ?? new Date();
  const byCompany = new Map<number, CaseRecord[]>();
  for (const record of await loadAllCases()) {
    byCompany.set(record.companyId, [...(byCompany.get(record.companyId) ?? []), record]);
  }
  const names = new Map(
    (await loadCompanyNames([...byCompany.keys()])).map(({ id, name }) => [id, name]),
  );
  return [...byCompany]
    .flatMap(([companyId, records]) => {
      const rate = rateOf(records, now);
      const companyName = names.get(companyId);
      return rate && companyName
        ? [{ ...rate, companyId, companyName, isShown: isEnough(rate) }]
        : [];
    })
    .sort((a, b) => b.people - a.people || a.companyName.localeCompare(b.companyName));
}
