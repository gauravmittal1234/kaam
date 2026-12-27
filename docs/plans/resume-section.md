# The Resume section

**The founder's ask (27 Dec 2026):** "one of the core sections should be CV resume part where candidate add
his existing CV or LinkedIn profile, and based on that, our system is generating multiple formats of resumes
that the candidate can generate. Even that will include a URL website based resume also, which is hosted on
the Rolish platform."

**Principle.** The confirmed profile is the only source. Formats are made by the program, not by AI: no cost
per use, nothing invented, the same facts in every format.

## What a person can do
1. **Bring it in.** Upload a CV (PDF or pasted text, as today) or LinkedIn: LinkedIn's own "Save to PDF" file
   goes through the same reader; LinkedIn's data export (ZIP, or Profile/Positions/Education/Skills CSV) is
   read by the program with no AI, into the same draft to check. Never sign in to or fetch from LinkedIn.
2. **Pick a format** and see it at once as a page:
   - *Classic*: one column, plain headings, safest for application systems.
   - *Modern*: name band and a side column for skills and education.
   - *Compact*: dense, aims at one A4 page.
   - *Impact*: the strongest results first (lines that carry a figure, chosen by rule), then jobs.
3. **Adjust, per format-independent settings**: which sections, which jobs and lines to show, order of skills,
   contact lines (email, phone, city, links) typed by the person and used only here, accent colour (4 choices).
4. **Download** PDF, Word (.docx) and plain text. Real text in the PDF, ₹ and Indian names correct.
5. **Publish a web resume** at `{APP_URL}/r/<address>`: a fast, good-looking public page, readable on a phone,
   with a download button. Opt-in; a preview first; says exactly what will be public. What is public is a copy
   taken when they press Publish; later profile changes show "Your profile has changed: update the page".
   Not listed for search engines unless they turn that on. Contact shown only if they choose it. Take it down
   in one press. The address: made from the name, can be changed, reserved words refused, old address stops working.
6. **For a job**: the tailored resume in a pitch downloads as the same PDF and Word formats, and the email to a
   company carries PDFs (`<Name> - Resume.pdf`, `<Name> - Case study.pdf`) instead of `.txt` and `.md`.
7. **What to improve**: a short list worked out by rules (jobs without results, lines without a figure, missing
   summary, gaps in dates, too long), each linking to the place to fix it. No score out of 100.

## Rules
- Pay, preferences, notice period, matches: never in any format or on the public page.
- Public page: no visitor tracking; `noindex` header unless turned on; 404 for unknown, taken-down, closed
  or deleted accounts, all the same; strict security policy; rate limit like other public pages.
- Deleting the account removes it all (register an erase step). Everything in audit without content.
- Staff can take a page down with a reason; the owner sees that it was, and cannot publish until staff allow it.
