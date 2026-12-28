// "Before you resign": the notice and in-hand calculators joined. Dates and pay are worked out there, not here.
import { addDays, daysBetween, workOutNotice } from './notice.mjs';
import { inHand } from './salary.mjs';

/**
 * `joinBy` is the joining date in the offer, or null. When it comes before the notice ends, the days between are
 * what a buyout or an early release has to cover. `monthlyPay` is the pay the buyout is counted on, 0 when not given.
 */
export function beforeYouResign({ resigned, length, unit, countsFirstDay = false, leaveDays = 0, monthlyPay = 0, joinBy = null, ctc = 0, variable = 0, basicShare = 0.5, pf = 'limit', today }) {
  const notice = workOutNotice({ resigned, length, unit, countsFirstDay, leaveDays, today });
  if (notice.error) return { error: notice.error, noticeDays: notice.noticeDays };
  if (joinBy && joinBy <= resigned) return { error: 'joins-too-soon' };
  const short = joinBy ? Math.max(0, daysBetween(addDays(joinBy, -1), notice.lastDay)) : 0;
  const perDay = monthlyPay / 30;
  return {
    ...notice, joinBy, short, perDay,
    spare: joinBy ? Math.max(0, daysBetween(notice.lastDay, joinBy) - 1) : 0,
    lastDayToJoin: joinBy ? addDays(joinBy, -1) : null,
    buyout: Math.round(perDay * short),
    pay: ctc ? inHand({ ctc, variable, basicShare, pf, professionalTax: 2500 }) : null,
  };
}
