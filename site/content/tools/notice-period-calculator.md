<!--
kind: tool
title: Notice Period Calculator India: Last Working Day | Rolish
description: Enter your resignation date and notice period to get your last working day, days left, earliest joining date and a rough buyout cost. Free, no login.
h1: Notice period calculator
name: Notice period calculator
intro: Put in the day you resigned and your notice period. You get your last working day, counted both ways companies count it.
card: Your last working day, counted both ways
peek: Resign 5 January, 60 days | Last day 6 March
order: 6
published: 2026-12-29
checked: 2026-12-29
related: /tools/before-you-resign/, /guides/notice-period-mail/, /tools/in-hand-salary-calculator/
-->
<div class="tool" id="notice">
<form class="tool-in" data-tool novalidate>
<div class="pair"><div class="field"><label for="resigned">Date you resigned</label><input id="resigned" type="date" value="2027-01-05" min="1990-01-01" max="2100-12-31" aria-describedby="resignedE"><p class="err" id="resignedE"></p></div>
<div class="field"><label for="notice-is">Notice period</label><select id="notice-is"><option value="15 days">15 days</option><option value="30 days">30 days</option><option value="45 days">45 days</option><option value="60 days" selected>60 days</option><option value="90 days">90 days</option><option value="1 months">1 month</option><option value="2 months">2 months</option><option value="3 months">3 months</option><option value="own">Another number of days</option></select></div></div>
<div class="field" id="ownF" hidden><label for="own">Notice in days</label><input id="own" inputmode="numeric" value="75" maxlength="3" aria-describedby="ownE"><p class="err" id="ownE"></p></div>
<div class="field"><label class="tick"><input type="checkbox" id="first"><span>My company counts the day I resigned as day 1</span></label></div>
<details class="extra"><summary>Leave adjusted, or buying out some days</summary>
<div class="pair"><div class="field"><label for="leave">Days off your notice for leave</label><input id="leave" inputmode="numeric" value="0" maxlength="3" aria-describedby="leaveH leaveE"><p class="hint" id="leaveH">Only if the company agreed. Count weekends too.</p><p class="err" id="leaveE"></p></div>
<div class="field"><label for="buyout">Days you want to buy out</label><input id="buyout" inputmode="numeric" value="0" maxlength="3" aria-describedby="buyoutE"><p class="err" id="buyoutE"></p></div></div>
<div class="field"><label for="pay">Monthly pay used for buyout, in ₹</label><input id="pay" inputmode="text" autocomplete="off" placeholder="60,000" aria-describedby="payH payE"><p class="hint" id="payH">Some companies use basic pay and some use gross. Your letter says which.</p><p class="err" id="payE"></p></div>
</details>
</form>
<div class="tool-out">
<p class="out-l">Last working day</p>
<p class="out" id="last">Saturday, 6 March 2027</p>
<p class="out-n" id="weekend">This is a Saturday. If your office is shut, ask HR if the letter will say Friday, 5 March 2027 or Monday, 8 March 2027.</p>
<dl class="lines">
<div><dt id="otherL">If the day you resigned is day 1</dt><dd id="other">Friday, 5 March 2027</dd></div>
<div><dt>Earliest weekday to join</dt><dd id="joinDay">Monday, 8 March 2027</dd></div>
<div id="leftRow" hidden><dt id="leftL">Days left from today</dt><dd id="left"></dd></div>
<div id="costRow" hidden><dt>Buyout, rough estimate</dt><dd id="cost"></dd></div>
</dl>
<div class="acts js-only"><button class="btn" type="button" id="cal">Add to calendar</button><button class="btn line" type="button" id="print">Print</button></div>
<p class="sr" role="status" aria-live="polite" id="said"></p>
</div>
</div>
<noscript><p class="note">The form above needs JavaScript. The rule, a worked table and the mail are below and need nothing.</p></noscript>

## Mail to confirm the date

<p>Send this once you have the date. It changes as you fill in the form.</p>

<div id="live-mail">@filled(notice-mail)</div>

Need a different one? See [six notice period mails](/guides/notice-period-mail/).

## How we count

- **Days:** the day after you resign is day 1. Resign on 5 January 2027 with 60 days, and the last day is 6 March.
- **If the day you resign is day 1:** everything ends one day sooner, on 5 March. Some companies count this way, and [one well-known calculator](https://www.weekday.works/notice-period-calculator) has it as an option too.
- **Months:** the same date, that many months later. 5 January and 2 months is 5 March. If the month has no such date, it is the month's last day, so 31 December and 2 months is 28 February.
- **Weekends and holidays count.** Notice runs on calendar days unless your letter says working days.

Notice from **5 January 2027**, both ways:

@filled(notice)

## Two months is not 60 days

From 5 January 2027, 60 days ends on 6 March and 2 months ends on 5 March. Over longer periods the gap can be two or three days. Read the exact words in your appointment letter and use those.

## Leave and buyout

**Leave.** Some companies let you set unused leave against notice. Many do not, or only with your manager's approval. Do not take the days off your date until someone agrees in writing.

**Buyout.** The usual sum is monthly pay ÷ 30 × days not served. On ₹60,000 a month, 15 days is ₹30,000. Companies differ on using basic or gross pay, and the employer can say no @src(pazcare). Your letter or HR policy decides, so treat our figure as a guess.

## When your pay should come

If you resign, the wages due to you must be paid within two working days @src(wages). This law has been in force since 21 November 2025 @src(codes).

One legal writer reads the two days as starting from your last working day, not the day you resign. The same article says gratuity is outside this rule, and that leave encashment may be argued over @src(livelaw). So say "wages due" in your mail, not "full settlement".

## If the company has a different date

1. Ask how they counted. It is often day 1, or days against months.
2. Reply with the line from your appointment letter.
3. If the gap is a day or two, agree on theirs in writing. A clean relieving letter is worth more than a day.
4. Do not promise a joining date to the new company until the release date is confirmed.

Not resigned yet? [Before you resign](/tools/before-you-resign/) puts the dates, the buyout and the new pay on one page.

<div class="hing" lang="hi-Latn"><h2 id="notice-period-kya-hota-hai">Notice period kya hota hai?</h2><p>Resign karne ke baad aapko kuch din aur kaam karna hota hai. Isi time ko notice period kehte hain. Kitne din ka hoga, yeh aapke appointment letter mein likha hota hai, jaise 30, 60 ya 90 din.</p><p>Pehle nikalna ho to do raaste hain: company early release de de, ya aap bache hue dino ka paisa de dein. Doosre ko buyout kehte hain. Dono mein company ka haan likhit mein lena zaroori hai.</p></div>

## Sources

General information, not legal advice. Written with the help of AI and checked against these sources.

@sources
