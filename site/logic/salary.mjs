// CTC to in-hand pay for the tax year 2026-27, new tax regime, for a person living in India under
// the default regime with no income but salary. Sources are listed on the page.
export const RULES = {
  year: '2026-27',
  // Income-tax Act 2025, section 202(1): the part of income up to `to` is taxed at `rate`.
  slabs: [[400000, 0], [800000, 0.05], [1200000, 0.1], [1600000, 0.15], [2000000, 0.2], [2400000, 0.25], [Infinity, 0.3]],
  standardDeduction: 75000, // section 19(1), serial 2
  rebateUpTo: 1200000, rebateMost: 60000, // section 156(2)
  surcharge: [[5000000, 0.1], [10000000, 0.15], [20000000, 0.25]], // above each limit
  cess: 0.04,
  pfRate: 0.12, pfWageLimit: 25000, pfWageLimitBefore: 15000, // the limit is a month's wages
  employerFundsUntaxed: 750000, // section 17(1)(h)
  gratuity: 15 / 26 / 12, // 15 days' wages a year, a month being 26 days: 4.81% of basic
};

const slabTax = (income) => {
  let tax = 0, from = 0;
  for (const [to, rate] of RULES.slabs) {
    if (income > from) tax += (Math.min(income, to) - from) * rate;
    from = to;
  }
  return tax;
};
const surchargeRate = (income) => RULES.surcharge.reduce((rate, [above, r]) => (income > above ? r : rate), 0);

/** Income tax for a year on taxable income, that is, after the standard deduction. */
export function incomeTax(income) {
  income = Math.max(0, income);
  let tax = slabTax(income);
  let relief = 0;
  if (income <= RULES.rebateUpTo) relief = Math.min(tax, RULES.rebateMost);
  // Just above the limit, the tax is never more than the income above the limit.
  else relief = Math.max(0, tax - (income - RULES.rebateUpTo));
  tax -= relief;
  let surcharge = tax * surchargeRate(income);
  // The same idea at each surcharge limit.
  const limit = RULES.surcharge.map(([above]) => above).filter((above) => income > above).pop();
  if (limit) {
    const atLimit = slabTax(limit) * (1 + surchargeRate(limit));
    surcharge = Math.min(surcharge, Math.max(0, atLimit + (income - limit) - tax));
  }
  const cess = (tax + surcharge) * RULES.cess;
  return { relief, tax, surcharge, cess, total: tax + surcharge + cess };
}

/**
 * `pf`: 'limit' counts 12% of basic up to the wage limit, 'full' 12% of all of basic, 'none' no PF.
 * `basicShare` is a share of the fixed part of the CTC. Amounts are for a year unless the name says month.
 */
export function inHand({ ctc, variable = 0, basicShare = 0.5, pf = 'limit', gratuityInCtc = true, professionalTax = 0 }, rules = RULES) {
  const fixed = ctc - variable;
  const basic = fixed * basicShare;
  const pfWages = pf === 'none' ? 0 : pf === 'full' ? basic : Math.min(basic, rules.pfWageLimit * 12);
  const employerPf = pfWages * rules.pfRate;
  const employeePf = employerPf;
  const gratuity = gratuityInCtc ? basic * rules.gratuity : 0;
  const gross = fixed - employerPf - gratuity;
  const taxedPf = Math.max(0, employerPf - rules.employerFundsUntaxed);
  // Professional tax is not taken off here: section 202(2) does not allow it in the new regime.
  const taxable = Math.max(0, gross + taxedPf - rules.standardDeduction);
  const taxableWithVariable = Math.max(0, gross + variable + taxedPf - rules.standardDeduction);
  const tax = incomeTax(taxable);
  const taxOnAll = incomeTax(taxableWithVariable);
  const year = gross - employeePf - professionalTax - tax.total;
  return {
    ctc, variable, fixed, basic, employerPf, employeePf, gratuity, gross, taxable, taxableWithVariable, tax, taxOnAll,
    professionalTax, year, month: year / 12,
    variableTax: taxOnAll.total - tax.total,
    variableAfterTax: variable - (taxOnAll.total - tax.total),
    basicMonth: basic / 12,
  };
}
export const PF_CHOICES = ['limit', 'full', 'none'];
export const eachPf = (offer) => Object.fromEntries(PF_CHOICES.map((pf) => [pf, inHand({ ...offer, pf })]));
