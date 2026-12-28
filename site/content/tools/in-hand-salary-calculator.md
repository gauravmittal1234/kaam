<!--
kind: tool
title: In-Hand Salary Calculator India FY 2026-27 | Rolish
description: Turn CTC into monthly in-hand pay with FY 2026-27 tax slabs and the new ₹25,000 PF limit. Compare two offers side by side. Nothing you type is sent.
h1: In-hand salary calculator for 2026-27
name: In-hand salary calculator
intro: Type your CTC to see what reaches your bank each month, and where the rest goes. New tax regime, with the ₹25,000 PF limit.
card: CTC to monthly pay, and two offers compared
peek: CTC of ₹15 lakh | About ₹1,08,599 a month
published: 2026-12-29
checked: 2026-12-29
related: /tools/before-you-resign/, /guides/current-and-expected-ctc/, /tools/notice-period-calculator/
-->
<div class="tool" id="salary">
<form class="tool-in" data-tool novalidate>
<fieldset class="offer" data-offer="a"><legend id="legA">Your offer</legend>
<div class="field"><label for="a-ctc">CTC a year, in ₹</label><input id="a-ctc" class="big-in" autocomplete="off" value="12,00,000" aria-describedby="a-ctcH a-ctcE"><p class="hint" id="a-ctcH">₹12 lakh</p><p class="err" id="a-ctcE"></p></div>
<div class="field"><label for="a-var">Variable pay or bonus inside it, in ₹</label><input id="a-var" autocomplete="off" value="0" aria-describedby="a-varE"><p class="err" id="a-varE"></p></div>
<div class="field"><label for="a-pf">Provident fund (PF)</label><select id="a-pf"><option value="limit" selected>12% up to ₹25,000 basic</option><option value="full">12% of full basic</option><option value="none">No PF</option></select></div>
<details class="extra"><summary>Basic, gratuity and professional tax</summary>
<div class="field"><label for="a-basic">Basic, as % of fixed CTC</label><input id="a-basic" inputmode="decimal" value="50" maxlength="5" aria-describedby="a-basicE"><p class="err" id="a-basicE"></p></div>
<div class="field"><label for="a-pt">Professional tax a year, in ₹</label><input id="a-pt" autocomplete="off" value="2,500" aria-describedby="a-ptH a-ptE"><p class="hint" id="a-ptH">₹2,500 is the most anyone pays. Put 0 if your state has none.</p><p class="err" id="a-ptE"></p></div>
<div class="field"><label class="tick"><input type="checkbox" id="a-grat" checked><span>Gratuity is counted inside my CTC</span></label></div>
</details></fieldset>
<button class="btn line js-only" type="button" id="compare" aria-expanded="false" aria-controls="offerB">Compare with another offer</button>
<div id="offerB" hidden></div>
</form>
<div class="tool-out">
<div class="heads"><div><p class="out-l" id="inA">In-hand a month</p><p class="out" id="outA">₹91,388</p></div><div id="headB" hidden><p class="out-l">Offer 2 a month</p><p class="out" id="outB"></p></div></div>
<p class="out-n" id="note">After PF, professional tax and income tax. Variable pay is not in this figure.</p>
<div id="split"><div class="table nums"><table><caption class="sr">Where the CTC goes</caption><thead><tr><th scope="col">CTC of ₹12 lakh</th><th scope="col">A month</th><th scope="col">A year</th></tr></thead><tbody><tr><th scope="row">CTC</th><td>₹1,00,000</td><td>₹12,00,000</td></tr><tr><th scope="row">Employer PF</th><td>-₹3,000</td><td>-₹36,000</td></tr><tr><th scope="row">Gratuity</th><td>-₹2,404</td><td>-₹28,846</td></tr><tr><th scope="row">Your PF</th><td>-₹3,000</td><td>-₹36,000</td></tr><tr><th scope="row">Professional tax</th><td>-₹208</td><td>-₹2,500</td></tr><tr><th scope="row">Income tax</th><td>₹0</td><td>₹0</td></tr><tr class="sum"><th scope="row">In-hand</th><td>₹91,388</td><td>₹10,96,654</td></tr></tbody></table></div></div>
<p class="out-n" id="bonus" hidden></p>
<div id="cases"><p class="out-l">The same offer under each PF choice</p><dl class="lines"><div><dt>PF up to the ₹25,000 limit</dt><dd>₹91,388</dd></div><div><dt>PF on full basic</dt><dd>₹85,388</dd></div><div><dt>No PF</dt><dd>₹97,388</dd></div></dl></div>
<p class="note" id="care" hidden></p>
<div class="acts js-only"><button class="btn line" type="button" id="print">Print</button></div>
<p class="fine">An estimate, not tax advice. Your payslip decides.</p>
<p class="sr" role="status" aria-live="polite" id="said"></p>
</div>
</div>
<noscript><p class="note">The form above needs JavaScript. A filled table for seven salaries and every formula are below.</p></noscript>

## In-hand salary for common CTCs

Basic is 50% of CTC. Employer PF and gratuity are inside the CTC, professional tax is ₹2,500 a year, there is no variable pay, and the new tax regime applies for a full year.

@filled(salary)

At ₹6 lakh both columns match, because basic is exactly ₹25,000 a month. Up to ₹12 lakh CTC, no income tax is due in these cases.

## Why in-hand is less than CTC ÷ 12

Here is a CTC of ₹15 lakh, on the ₹25,000 PF limit:

@filled(breakdown)

- **Employer PF** is the company's 12%. It goes to your PF account and part of it to the pension scheme, not to your bank.
- **Gratuity** is 15 days' wages for each year, taking a month as 26 days @src(sscode). That is 4.81% of basic a year. You normally get it only after five years of service, or after one year on a fixed-term contract @src(fte). If you leave earlier, this part of your CTC never reaches you.
- **Variable pay** depends on results and dates. We keep it out of the monthly figure.

## The tax rates we use

For income from 1 April 2026 to 31 March 2027, under the new regime, which is the default @src(ita). This year's Budget kept the rates as they were @src(budget).

| Taxable income | Rate on that part |
|---|---|
| Up to ₹4 lakh | Nil |
| ₹4 lakh to ₹8 lakh | 5% |
| ₹8 lakh to ₹12 lakh | 10% |
| ₹12 lakh to ₹16 lakh | 15% |
| ₹16 lakh to ₹20 lakh | 20% |
| ₹20 lakh to ₹24 lakh | 25% |
| Above ₹24 lakh | 30% |

- **Taxable income** is gross pay less the ₹75,000 standard deduction (section 19). Your own PF and professional tax are not taken off in the new regime.
- **Up to ₹12 lakh taxable**, a rebate of up to ₹60,000 brings the tax to zero (section 156).
- **Just above ₹12 lakh**, the tax before cess is never more than the income above ₹12 lakh. At ₹12,10,000 it is ₹10,000.
- **Cess** of 4% is added. A surcharge starts above ₹50 lakh taxable.

## What changed in PF on 17 September 2026

The monthly wage limit for PF went from ₹15,000 to ₹25,000 @src(pffaq). At 12%, PF on the limit went from ₹1,800 to ₹3,000 a month, from you and from the company.

| Your PF before | What happens now |
|---|---|
| Paid on the ₹15,000 limit | Moves to your wages or ₹25,000, whichever is lower. In-hand falls |
| Paid on full basic | No change because of the new limit |
| No PF, wages up to ₹25,000 | You must now be a member |
| No PF, wages above ₹25,000 | You may stay out, under the scheme's rules |

This table follows a law firm's note @src(elp). The money moves to your PF account, and the company adds its share. But if your CTC is fixed and includes employer PF, a rise in that share can also shrink your gross pay. Ask HR how they handled it.

## Must basic be 50% of CTC?

No. The Code on Wages limits what can be left out of "wages". If allowances and other excluded parts are more than half of total pay, the extra is counted as wages @src(wages). It does not fix basic at 50% of CTC @src(ssrana).

It can matter for you. If basic is low, PF and gratuity may be worked out on more than basic, and in-hand will be a little lower than this page shows. Ask which figure is your "PF wages".

## Professional tax

States and local bodies may charge it, up to ₹2,500 a year for one person @src(art276). Maharashtra and Karnataka take ₹200 a month and ₹300 in February, above their pay limits @src(mhpt) @src(kapt). It depends on your state. We do not list them all, because the sources we found disagree. Check a payslip from your city.

## Questions to ask HR before you sign

1. What is my fixed pay, and how much is variable? When was variable last paid, and at what share?
2. Is employer PF inside the CTC? Is it on ₹25,000 or on full basic?
3. Is gratuity inside the CTC?
4. Is the joining bonus or relocation money inside the first-year CTC? Must I return it if I leave?
5. Can you share a sample payslip for this offer?

Once you have the answers, [Before you resign](/tools/before-you-resign/) lists what to get in writing.

## What we leave out

The old tax regime, HRA and other old-regime deductions, NPS, ESI (for lower wages), labour welfare fund, insurance and meal cards, a change of job or salary in the middle of the year, and other income. The figures assume you are resident in India. Companies also spread tax through the year in different ways, so one month can differ from the next.

## Sources

An estimate, not tax advice. Written with the help of AI and checked against these sources.

@sources
