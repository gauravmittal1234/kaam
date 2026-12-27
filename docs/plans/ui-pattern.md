# How a Rolish screen is built

The pattern set by Home, Jobs, one job and Applications. Every other screen follows it.
Read `src/components/ui/Page.tsx`, `src/styles/tokens.css` and `src/modules/matching/components/matches.module.css` first.

**Bar.** A senior designer at LinkedIn would ship it. The founder called the old screens "1 out of 10,
under-designed, lazy". Restyling the old layout is not enough: decide what the person came to do,
put that first, and remove what does not help.

**Layout**

- The page title sits on the ground (`PageHeader`), never in a card. Cards hold content.
- `Frame`: `three` (224 / rest / 300) for homes; `rail` (rest / 324) for a thing plus facts about it;
  `work` (rest / 360) for a workspace; `single` (680) for forms and settings. A list may use the full width.
- List and detail side by side (400 / rest) for messages and applicants; on a phone, one at a time.
- Cards touch the edges with `--pad`. Gaps come only from `--sp-*`.

**Hierarchy**

- One solid indigo button in a view, for the main thing to do. Everything else is `outline` or `ghost`.
- Marigold means "this needs you" or the brand. Never decoration.
- Rows: mark or avatar, title, one or two quiet lines, then state and one action. The whole row opens the thing.
- Rare or destructive actions go last and quiet, or in a menu. Destructive ones confirm.
- A job is always `JobCard` (`src/components/job-card`): `card` in a list to choose from, `row` inside a card
  with its own title, `inset` when it is mentioned in something else. Do not lay one out by hand.
- Type only from the `--t-*` shorthands; colour, radius, motion only from tokens.

**Words**

- Say each thing once. One line of help at most, only where a person would get stuck.
- Explanations of how Rolish works go at the end or behind "How this works", not on top.
- Buttons say what happens. No jargon, no em dashes, no invented numbers or praise.
- Keep every promise about privacy and consent, and every legal line. Shorten, do not drop.

**Always**

- Works at 1440, 1024 and 390 with no sideways scroll; touch targets 40px or more on a phone.
- Empty, loading, error and long-text states are designed, not left over.
- Keyboard: visible focus, right order, labels on every field, headings in order with one h1.
- The content security policy blocks `style={{…}}`. Use classes, or SVG attributes.
- Keep `data-testid`s. Where words or places change, change the browser tests in `e2e/` with them.
