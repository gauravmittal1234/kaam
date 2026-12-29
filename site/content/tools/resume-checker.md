<!--
kind: tool
title: Free Resume Checker: No Score, No Upload | Rolish
description: Paste your resume and get a few exact questions, like how many people were in the team you led. Your number finishes the line. No login, no score.
h1: Resume checker: find what your lines leave out
name: Resume checker
intro: Paste your resume. We ask at most five questions, each about one line of yours. Your answer finishes the line.
card: Finds the lines with a number missing, and asks you for it
peek: You led a team. How many people? | Led the support team of ___ people
order: 1
published: 2026-12-29
checked: 2026-12-29
related: /tools/interview-questions/, /resume-templates/, /guides/resume-format-for-freshers/, /guides/resume-with-career-gap/
-->
<div class="tool" id="missing">
<form class="tool-in" data-tool novalidate>
<div class="field"><label for="resume">Your resume, or a few lines of it</label><textarea id="resume" class="tall-in" rows="13" autocomplete="off" spellcheck="false" aria-describedby="resumeH resumeE" placeholder="Led the support team for the Pune centre&#10;Handled customer queries on call and chat"></textarea><p class="err" id="resumeE"></p><p class="hint" id="resumeH">Open your Word file or PDF, select all, copy, and paste here. It stays in this browser and is not sent or saved.</p></div>
<div class="acts js-only"><button class="btn" type="submit" id="read">Find the missing lines</button><button class="btn line" type="button" id="try-sample">Try a sample</button></div>
</form>
<div class="tool-out" id="ask">
<p class="out-l">An example</p>
<p class="your"><span>The line says</span>Led the support team for the Pune centre</p>
<p class="out">How many people?</p>
<p class="new-line">Led the support team of <span class="gap-s">your number</span> people for the Pune centre</p>
<p class="out-n">Only you know the number, so the gap stays empty until you fill it.</p>
</div>
</div>
<p class="sr" role="status" aria-live="polite" id="said"></p>
<noscript><p class="note">The box above needs JavaScript. The table below has the same questions, to go through your resume by hand.</p></noscript>

## The questions, to use by hand

Read each line about your work. If it looks like one on the left, answer the question beside it.

| Your line says | Ask yourself | The finished line |
|---|---|---|
| Led the support team | How many people? | Led the support team of ___ people |
| Handled customer queries | How many a day? | Handled ___ customer queries a day |
| Reduced delivery time | From what, to what? | Reduced delivery time from ___ to ___ days |
| Increased sales in the north region | By how much? | Increased sales by ___% in the north region |
| Prepared monthly MIS reports | How many people use them? | Prepared monthly MIS reports, used by ___ people |
| Trained new joiners | How many? | Trained ___ new joiners |
| Managed various projects | How many is "various"? | Managed ___ projects |

## Why we give no score

We know of no honest way to turn a resume into one number. Two people can read the same page and want different things from it. So this page does not grade you, and it does not promise that any software will like your resume.

It does one thing. It finds a line that says what you did and leaves out how much, and it asks you.

## Where to find a number you have forgotten

- **Size:** people in the team, shops in your area, customers on your list.
- **How often:** calls a day, reports a month, orders a week.
- **Time:** how long it took before you changed something, and after.
- **Money:** a budget you looked after, or sales you brought in.

Look in old appraisal mails, monthly reports and your calendar. A careful estimate is fine if you can explain it. "About 40 calls a day" is a good line. A number you cannot explain is worse than none, because the interview will go there first.

## When there is no number

Not every line needs one. A page where each line has a figure is tiring to read, so we stop asking once half of your lines have one. For the others, say who it was for, or what changed after. Press "I have no number" and we help with that instead.

## What to check yourself

The checker uses fixed rules. No AI reads your resume, and it never leaves your browser. The rules read English only, and they can miss a line or ask about the wrong one. Skip those. They do not check spelling, layout, or whether the resume fits the job.

Pasting from a PDF can break lines or mix two columns. If a question shows a jumbled line, paste that part again from the Word file.

Starting from nothing? Take one of the [fourteen resume templates](/resume-templates/), in Word and PDF. There are full samples [for freshers](/guides/resume-format-for-freshers/), [with a career gap](/guides/resume-with-career-gap/), and for [product managers](/resume/product-manager/), [sales executives](/resume/sales-executive/) and [customer support](/resume/customer-support-executive/). Once the page is ready, see [the question you are likely to be asked](/tools/interview-questions/).

The rules and the advice on this page are our own view. We wrote both with the help of AI.
