# Resume section: decisions

To be numbered and moved to `docs/DECISIONS.md`.

| # | Decision | Why | Easy to change? |
| --- | --- | --- | --- |
| n | The confirmed profile is the only source of every resume. One function turns it and the person's choices into one document, and the screen, PDF, Word, text and web page are all drawn from that. | A line cannot be right in one format and wrong in another, and no AI is paid for or able to invent anything. | Yes |
| n | Replaces 64: a pitch is sent with two PDFs, `Name - Case study.pdf` and `Name - Resume.pdf`. | The new PDF library writes the rupee sign and Devanagari with fonts we ship. A PDF is what a recruiter expects. | Yes |
| n | Pitch PDFs are always Classic in ink, made from the approved words and the name only. | The same approval must always give the same bytes, so a resend cannot differ from what was approved. | Yes |
| n | If a PDF cannot be made, the pitch is not sent and the person is told. Mail that was already on its way when this changed keeps its old text files. | A pitch must never arrive without the files it mentions, or with different ones the second time. | Yes |
| n | PDFs use `@react-pdf/renderer` 4.9.2, with Inter and Noto Sans Devanagari kept in `src/modules/resumes/fonts` with their licences. | Runs without a browser on a small server, and `deploy/package.sh` already packs `src`. | Yes |
| n | Word files are written by us, with no package. | A resume needs headings, lines and tabs only. | Yes |
| n | A LinkedIn profile comes in only from the person's own data export, read by rules, into the same draft to check. | Signing in to or reading LinkedIn pages breaks its terms. An export costs nothing to read. | Yes |
| n | The web resume is a copy made when Publish is pressed. Later changes wait for "Update the page". | Nothing becomes public that the person did not see first. | Yes |
| n | No contact line is on the web resume or its PDF unless it is ticked there. All start off. | A public phone number cannot be taken back. | Yes |
| n | Search engines are kept out unless the person turns listing on, and always while `INVITED_EMAILS` is set. The public PDF is never listed. | The safe choice is the default, and private testing stays private. | Yes |
| n | An address given up stays reserved for the same person, up to 8 each. | An old link on a sent CV must not open somebody else's page. | Yes |
| n | Every reason a page is not there gives the same 404. The page has no scripts, cookies or counting, and each caller gets 60 requests a minute. | It must not reveal who has an account or a page that was taken down. | Yes |
| n | Staff take a page down with a reason from a short list. The copy is deleted, the owner sees the reason, and cannot publish until staff allow it. | Enough to act on a report. Appeals go by email for now. | Yes |
| n | In the menu bar, Resume takes the place of Profile. Profile moves into the Me menu. | People come back for the resume; the profile is behind it. | Yes |
| n | "What to improve" is a short list of rules with a link to each fix, and no score. | A score would be an invented number. | Yes |
