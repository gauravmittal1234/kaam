<!--
kind: tool
title: Follow-Up Email After Interview: Free Writer | Rolish
description: Answer a few short questions and get a polite follow-up email after an interview, an application or a missed date. No AI, no login, nothing is sent.
h1: Write a follow-up email
name: Follow-up email writer
intro: Answer a few questions and copy a short, polite mail. It also tells you which day to send it.
card: A short, polite mail and the day to send it
peek: Five working days after the interview | “Business Analyst interview, 5 January: any update?”
order: 4
published: 2026-12-29
checked: 2026-12-29
related: /tools/interview-questions/, /guides/mail-to-hr-for-job/, /guides/current-and-expected-ctc/
-->
<div class="tool" id="follow">
<form class="tool-in" data-tool novalidate>
<div class="field"><label for="situation">What happened?</label><select id="situation"><option value="interviewed">Interviewed, no reply yet</option><option value="applied">Applied, no reply yet</option><option value="promised">HR gave a date, it has passed</option><option value="offer">Offer letter has not come</option><option value="second">No reply to my first mail</option></select></div>
<div class="pair"><div class="field"><label for="role">Role</label><input id="role" maxlength="80" autocomplete="off" placeholder="Business Analyst"></div>
<div class="field"><label for="date" id="dateL">Date of the interview</label><input id="date" type="date" min="2020-01-01" max="2100-12-31" aria-describedby="dateE"><p class="err" id="dateE"></p></div></div>
<div class="pair"><div class="field"><label for="their">Their name</label><input id="their" maxlength="60" autocomplete="off" placeholder="Neha"></div>
<div class="field"><label for="me">Your name</label><input id="me" maxlength="60" autocomplete="off" placeholder="Rohit Verma"></div></div>
<div class="field" id="companyF" hidden><label for="company">Company</label><input id="company" maxlength="80" autocomplete="off"></div>
<div class="field"><label for="topic" id="topicL">One thing you talked about (optional)</label><input id="topic" maxlength="120" autocomplete="off" placeholder="the monthly stock report" aria-describedby="topicH"><p class="hint" id="topicH">It goes after the word "about", so start with a small letter.</p></div>
<div class="field"><label class="tick"><input type="checkbox" id="other"><span>I have another offer and must reply by a date</span></label></div>
<div class="field" id="deadlineF" hidden><label for="deadline">Date you must reply by</label><input id="deadline" type="date" min="2020-01-01" max="2100-12-31"><p class="hint">Tick this only if it is true. They may ask about it.</p></div>
</form>
<div class="tool-out">
<div id="live-mail">@filled(interviewed)</div>
<p class="out-n" id="send">Interviewed on Tuesday, 5 January? Send it on Tuesday, 12 January 2027, five working days later.</p>
<div class="acts js-only"><a class="btn line" id="open" href="mailto:">Open in my mail app</a></div>
<p class="fine js-only">You add the address and press send. This page sends nothing.</p>
<p class="sr" role="status" aria-live="polite" id="said"></p>
</div>
</div>
<noscript><p class="note">The form above needs JavaScript. All five mails are written out below to copy by hand.</p></noscript>

## How long to wait

| What happened | Send it |
|---|---|
| Interview, no date given | After five working days |
| HR gave a date | One working day after that date |
| You applied | After seven working days |
| First follow-up had no reply | After five more working days |

These are customs, not rules. Naukri suggests within a week of an interview @src(naukri). Apna suggests a day after the date they gave, or about a week if they gave none, and two follow-ups at most @src(apna). The wait after an application is our own view.

## After you applied

@filled(applied)

## When a promised date has passed

@filled(promised)

## When the offer letter is late

This one also mentions another offer. Leave that part out unless it is true.

@filled(offer)

## The second and last follow-up

@filled(second)

## When to stop

Two follow-ups are enough. After that, take it as a no and move on. If they come back later, nothing is lost.

Keep applying while you wait, even after a very good interview. Do not resign until you have the offer letter in hand, and see [what else to get in writing](/tools/before-you-resign/).

## Small things that hurt

- **"Just checking in" with nothing else.** Name the role and the date so they can find you.
- **Writing to five people at once.** Write to the person who dealt with you.
- **A phone call every day.** One mail does more.
- **An invented offer to rush them.** They may ask to see it.

## Sources

Written with the help of AI and checked against these sources.

@sources
