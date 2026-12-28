<!--
kind: tool
title: Job Search Chart Maker: Free Sankey Picture | Rolish
description: Type how many jobs you applied to, replies, interviews and offers. Get a clean flow chart to download as PNG or copy, and one line on the weak step.
h1: Your job search in one picture
name: Your search in one picture
intro: Type four numbers. You get a flow chart to keep or share, and one plain line about the weak step.
card: Four numbers in, a flow chart to share out
peek: chart
order: 2
published: 2026-12-29
checked: 2026-12-29
related: /guides/email-hiring-manager/, /tools/interview-questions/, /tools/follow-up-email/
-->
<div class="tool" id="search">
<form class="tool-in" data-tool novalidate>
<div class="pair"><div class="field"><label for="applied">Jobs you applied to</label><input id="applied" class="big-in" inputmode="numeric" autocomplete="off" value="60" maxlength="6" aria-describedby="appliedE"><p class="err" id="appliedE"></p></div>
<div class="field"><label for="replied">Companies that replied</label><input id="replied" class="big-in" inputmode="numeric" autocomplete="off" value="14" maxlength="6" aria-describedby="repliedH repliedE"><p class="hint" id="repliedH">A “no” counts as a reply.</p><p class="err" id="repliedE"></p></div></div>
<div class="pair"><div class="field"><label for="interviews">Companies that interviewed you</label><input id="interviews" class="big-in" inputmode="numeric" autocomplete="off" value="6" maxlength="6" aria-describedby="interviewsE"><p class="err" id="interviewsE"></p></div>
<div class="field"><label for="offers">Offers</label><input id="offers" class="big-in" inputmode="numeric" autocomplete="off" value="1" maxlength="6" aria-describedby="offersE"><p class="err" id="offersE"></p></div></div>
<div class="field"><label for="time">How long it took (optional)</label><input id="time" autocomplete="off" maxlength="24" placeholder="4 months" aria-describedby="timeH"><p class="hint" id="timeH">Leave out company names and pay. Many people may see a picture you share.</p></div>
<div class="step-w"><p class="lab-s">The weak step</p><p id="weak">You have an offer, and one is enough. If you search again, look at the first step: 46 of 60 applications got no reply.</p><p class="weak-to" id="weakTo"><a href="/guides/email-hiring-manager/">How to email a hiring manager</a></p></div>
</form>
<div class="tool-out">
<canvas class="picture js-only" id="picture" width="1080" height="1080" role="img" aria-label="Flow chart of a sample job search"></canvas>
<noscript><img class="picture" src="/img/search-sample.webp" width="1080" height="1080" alt="Flow chart of a sample search. 60 applications: 14 replies, 46 with no reply. 6 interviews, 8 with no interview. 1 offer, 5 with no offer."></noscript>
<p class="out-n" id="pictureN">These are sample numbers. Type your own.</p>
<div class="acts js-only"><button class="btn" type="button" id="save">Download picture</button><button class="btn line" type="button" id="copy">Copy picture</button><button class="btn line" type="button" id="share" hidden>Share</button></div>
<p class="sr" role="status" aria-live="polite" id="said"></p>
</div>
</div>
<noscript><p class="note">The form above needs JavaScript. The picture shows a sample, and the steps below can be worked out by hand.</p></noscript>

## What to count

Count companies, not mails or rounds. Three interviews at one company are one interview here.

| Box | What goes in |
|---|---|
| Applied | Every job you sent something to, by any route |
| Replied | A person wrote or called, even to say no. An automatic "we got your application" is not a reply |
| Interviews | Companies where you had at least one real conversation about the job |
| Offers | Offers made to you, even if you said no to them |

## How to read your weak step

We compare your steps with each other, and name the one where the largest share fell out. We do not compare you with other people, because we found no sound average for India.

- **Few replies.** What you send is the thing to change. Pick fewer jobs and [write to a person](/guides/email-hiring-manager/), with one idea for their team.
- **Replies, but few interviews.** Look at how fast you answer, and at notice period and pay. See [what to say for expected CTC](/guides/current-and-expected-ctc/).
- **Interviews, but no offer.** Practise aloud. Start with [one likely question](/tools/interview-questions/). If they went quiet, send [one short follow-up](/tools/follow-up-email/).

With small numbers, luck decides a lot. Two interviews and no offer says almost nothing about you.

## If you share it

The picture is yours. It has your four numbers, the time if you typed it, and our address in small letters at the foot. It holds no name and no company. If you are still employed, remember that your manager may be on LinkedIn too.

## How it is drawn

The bands are true to your numbers: twice as many people out, twice as thick. Only a count too thin to be seen is drawn a little thicker. This kind of chart is called a Sankey diagram. It is drawn on your own device, and nothing you type is sent or saved.

The advice here is our own view, written with the help of AI.
