<!--
kind: tool
title: Before You Resign: Checklist, Last Day, Buyout | Rolish
description: See your last working day, buyout cost and the in-hand pay of the new offer on one page, with a list of what to get in writing before you resign.
h1: Before you resign
name: Before you resign
intro: Your last working day, what a buyout would cost, the monthly pay of the new offer, and what to get in writing first.
card: Dates, buyout, new pay and what to get in writing
peek: Resign 5 January, 60 days | Free to join from 8 March
order: 5
published: 2026-12-29
checked: 2026-12-29
related: /tools/notice-period-calculator/, /tools/in-hand-salary-calculator/, /guides/notice-period-mail/
-->
<div class="tool" id="resign">
<form class="tool-in" data-tool novalidate>
<fieldset class="offer"><legend>Leaving</legend>
<div class="pair"><div class="field"><label for="resigned">Day you plan to resign</label><input id="resigned" type="date" value="2027-01-05" min="1990-01-01" max="2100-12-31" aria-describedby="resignedE"><p class="err" id="resignedE"></p></div>
<div class="field"><label for="notice-is">Notice period</label><select id="notice-is"><option value="15 days">15 days</option><option value="30 days">30 days</option><option value="45 days">45 days</option><option value="60 days" selected>60 days</option><option value="90 days">90 days</option><option value="1 months">1 month</option><option value="2 months">2 months</option><option value="3 months">3 months</option><option value="own">Another number of days</option></select></div></div>
<div class="field" id="ownF" hidden><label for="own">Notice in days</label><input id="own" inputmode="numeric" value="75" maxlength="3" aria-describedby="ownE"><p class="err" id="ownE"></p></div>
<div class="field"><label for="pay">Your monthly pay now, in ₹ (optional)</label><input id="pay" autocomplete="off" placeholder="60,000" aria-describedby="payH payE"><p class="hint" id="payH">Only for the buyout. Your letter says if it counts basic or gross.</p><p class="err" id="payE"></p></div>
</fieldset>
<fieldset class="offer joins"><legend>Joining</legend>
<div class="pair"><div class="field"><label for="ctc">New CTC a year, in ₹</label><input id="ctc" autocomplete="off" value="12,00,000" aria-describedby="ctcH ctcE"><p class="hint" id="ctcH">₹12 lakh</p><p class="err" id="ctcE"></p></div>
<div class="field"><label for="joinDate">Joining date they want</label><input id="joinDate" type="date" min="1990-01-01" max="2100-12-31" aria-describedby="joinDateH joinDateE"><p class="hint" id="joinDateH">Leave it empty if none is set.</p><p class="err" id="joinDateE"></p></div></div>
</fieldset>
<details class="extra"><summary>Leave, day 1, variable pay and PF</summary>
<div class="field"><label class="tick"><input type="checkbox" id="first"><span>My company counts the day I resign as day 1</span></label></div>
<div class="pair"><div class="field"><label for="leave">Days off your notice for leave</label><input id="leave" inputmode="numeric" value="0" maxlength="3" aria-describedby="leaveH leaveE"><p class="hint" id="leaveH">Only if the company agreed.</p><p class="err" id="leaveE"></p></div>
<div class="field"><label for="variable">Variable pay in the CTC, in ₹</label><input id="variable" autocomplete="off" value="0" aria-describedby="variableE"><p class="err" id="variableE"></p></div></div>
<div class="field"><label for="pf">Provident fund (PF) in the new job</label><select id="pf"><option value="limit" selected>12% up to ₹25,000 basic</option><option value="full">12% of full basic</option><option value="none">No PF</option></select></div>
</details>
</form>
<div class="tool-out">
<p class="out-l">Last working day</p>
<p class="out" id="last">Saturday, 6 March 2027</p>
<p class="out-n" id="fit">You can join from Monday, 8 March 2027, the first weekday after.</p>
<p class="out-l second">New in-hand pay a month</p>
<p class="out" id="hand">₹91,388</p>
<p class="out-n" id="handN">After PF, professional tax and income tax for 2026-27.</p>
<dl class="lines">
<div id="shortRow" hidden><dt>Days to cover before joining</dt><dd id="short"></dd></div>
<div><dt id="costL">Buyout, rough estimate</dt><dd id="cost">Add your monthly pay</dd></div>
<div><dt>If the day you resign is day 1</dt><dd id="other">Friday, 5 March 2027</dd></div>
</dl>
<div class="acts js-only"><button class="btn line" type="button" id="print">Print this page with the list</button></div>
<p class="fine">Estimates, not legal or tax advice. Your letters and payslip decide.</p>
<p class="sr" role="status" aria-live="polite" id="said"></p>
</div>
</div>
<noscript><p class="note">The form above needs JavaScript and shows a sample. The list below needs nothing. For the sums by hand, see how we count, further down.</p></noscript>
<div class="writing" id="list">
<fieldset><legend>Get these in writing before you resign</legend>
<p class="list-n" id="ticked">From the new company, by email from its own address or in the letter.</p>
<label class="tick"><input type="checkbox"><span><b>The offer letter itself.</b> Your title, place of work and the company's full name. A call or a chat message is not an offer.</span></label>
<label class="tick"><input type="checkbox"><span><b>Fixed and variable pay as two figures.</b> Ask what share of variable was paid last year, and when.</span></label>
<label class="tick"><input type="checkbox"><span><b>What sits inside the CTC.</b> Employer PF, gratuity, insurance, and any joining bonus.</span></label>
<label class="tick"><input type="checkbox"><span><b>A joining date you can meet.</b> <span id="joinSay">With the dates above, that is Monday, 8 March 2027 or later.</span></span></label>
<label class="tick"><input type="checkbox"><span><b>What the offer still depends on.</b> Background check, documents, references, a medical test. Ask which are done.</span></label>
<label class="tick"><input type="checkbox"><span><b>What you may have to pay back.</b> Joining bonus, moving costs or a buyout they paid, if you leave early.</span></label>
<label class="tick"><input type="checkbox"><span><b>Who pays the buyout.</b> If they said they will, how much and by when. Skip it if you do not need one.</span></label>
</fieldset>
<fieldset><legend>Get these from your present company after</legend>
<p class="list-n">On the day you resign, or soon after it.</p>
<label class="tick"><input type="checkbox"><span><b>A reply that names your last working day.</b> Use the <a href="/tools/notice-period-calculator/#mail-to-confirm-the-date">mail to confirm it</a>.</span></label>
<label class="tick"><input type="checkbox"><span><b>Any early release or buyout, agreed.</b> With the amount, and what pay it was counted on.</span></label>
<label class="tick"><input type="checkbox"><span><b>What happens to unused leave.</b> Paid out, set against notice, or lost.</span></label>
<label class="tick"><input type="checkbox"><span><b>When you get your dues and relieving letter.</b> The new company will ask for the letter.</span></label>
</fieldset>
</div>

## The order that keeps you safe

1. Get the offer in writing, and read every line of it.
2. Agree on a joining date that your notice allows.
3. Talk to your manager, then send the [resignation mail](/guides/notice-period-mail/) the same day.
4. Get your last working day confirmed by reply.
5. Tell the new company the confirmed date.

Until step 1 is done, keep your job. An offer on the phone can change, and so can the pay in it.

## If the new company wants you sooner

You have three ways, and all need a yes in writing from your present company:

- **Early release.** They let you go sooner at no cost. Ask for this first, with a plan to hand over your work.
- **Leave against notice.** Some companies set unused leave against the days. Many do not.
- **Buyout.** You, or the new company, pay for the days you do not serve. The employer can say no @src(pazcare).

Often the simplest answer is a later joining date. Ask the new company before you spend money.

## How we count

- **Last day:** the day after you resign is day 1, and weekends count. Months run to the same date. The [notice period calculator](/tools/notice-period-calculator/) shows both ways of counting and gives a calendar file.
- **Days to cover:** the days from the joining date they want up to your last working day.
- **Buyout:** monthly pay ÷ 30 × days to cover. Companies differ on basic or gross pay, so treat it as a guess.
- **New in-hand pay:** new tax regime for 2026-27, basic at 50% of fixed pay, gratuity inside the CTC, professional tax of ₹2,500 a year, and PF as you choose. Variable pay is left out of the monthly figure. The [in-hand salary calculator](/tools/in-hand-salary-calculator/) shows each step, its sources, and two offers side by side.

## Your last pay

If you resign, the wages due to you must be paid within two working days @src(wages). This law has been in force since 21 November 2025 @src(codes). Gratuity is outside this rule, and one legal writer counts the two days from your last working day @src(livelaw).

## Check that the offer is real

Never pay for an offer letter, training or a laptop. Look up the company's website yourself, and write to an address there. The telecom department has a short note on [fake job calls](https://sancharsaathi.gov.in/SancharSaathiDocuments/KeepYourselfAwareDocuments/FakeJobCalls.pdf) @src(scam).

## Sources

General information, not legal or tax advice. The list is our own view. Written with the help of AI and checked against these sources.

@sources
