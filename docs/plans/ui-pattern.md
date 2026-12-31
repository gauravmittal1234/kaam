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
- Four whole-page layouts for the rest: `SplitView`, `Board`, `DocumentView`, `StepView` (below).
- Cards touch the edges with `--pad`. Gaps come only from `--sp-*`.

**Hierarchy**

- One solid indigo button in a view, for the main thing to do. Beside it:
  `quiet` for the second choice, `outline` for an action in a row, `ghost` for the rare one.
- Marigold means "this needs you" or the brand. Never decoration.
- Rows: mark or avatar, title, one or two quiet lines, then state and one action. The whole row opens the thing.
- Rare or destructive actions go last and quiet, or in a menu. Destructive ones
  confirm with `ConfirmButton isDestructive`.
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

**The head of a page, with room (961px and wider)**

- `PageDeck` is one white line under the top bar: the places of the section, then what can be done.
  The name of the page is for the ear only: the top bar already says it. No greeting, no second title.
- A second white line (`DeckRow`) is for one search and the filters. It returns, slim, on scrolling up.
- `Strip` stands on the ground right over the list: how many, then what is saved and the order.
- Pages scroll first (`data-page-first`). Only one slim row stays.

**Filters: one family, everywhere**

`FilterRow` and `SortPill` from `@/components/ui`. Never a native `<select>` for a filter or an order
on a wide screen, and never a layout of your own.

- A pill for each `FilterPart`, then "All filters", then "Reset" while something is on. A pill that is
  set is filled and says what is set: "Pune +2", "Last 7 days".
- A pill opens a panel with ticks or one choice, how many each finds, "Reset" and "Show 149 jobs".
  Choices count at once and apply on that button. Escape or a press outside leaves without a change.
  One choice of a few (`PickPill`, `SortPill`) applies at the press and closes: it has no buttons.
- A pill is never cut. What does not fit stands in "All filters", which stays at the end of the row.
- Place is one list of ticks everywhere: Remote, India with its cities, Abroad with its countries.
- How many the list has is said over the list, not among the filters.
- "All filters" has every part in the same order. Parts that are rarely used stand only there (`isTucked`).
- The order is a pill too, and always says itself: "Sort: Newest".
- `countFor` asks the server how many a choice would show; `onApply` puts it in the address.
- A phone has the one button, which opens the same thing as a sheet.
- Stages and groups of a list are `ChoiceChips`: links in the look of the pills, applied at once.
- Off and on at once is `Switch`. Dates leave the year out where only one can be meant (`writeNearDay`,
  `writeShortDay` in `@/lib/india-time`).

# The kit

Everything comes from `@/components/ui`, except `ConfirmButton` (`@/components/forms`). See all of
it at `/dev/kit` on a development server (`?view=document`, `step`, `bar`, `sections`).
Used for real in Messages, Applicants and the discard dialog of a pitch.

## Over the page

**`ConfirmButton`**: before anything that cannot be taken back or that tells somebody something.

```tsx
<ConfirmButton
  label="Discard this pitch"
  confirmLabel="Discard it"
  keepLabel="Keep it"
  isDestructive
  question="Discard this pitch? You cannot get it back."
  action={() => discardPitchAction(id)}
/>
```

The first question becomes the title; a `question` that is not plain text needs `title`. Red only
with `isDestructive`. Say what happens and who is told in the dialog, never in a `Popover`.

**`Dialog`**: one question or one short form. **`Drawer`** (or `DrawerButton`, which holds its own
state): facts, history and settings that belong to what is on the screen. On a phone it is a sheet.

```tsx
<DrawerButton label="Interviews" title="Upcoming interviews">{list}</DrawerButton>

<Dialog title="Add a figure" isOpen={isOpen} isLocked={pending} onClose={close}
  actions={<><Button variant="primary">Save</Button><Button variant="quiet">Cancel</Button></>}>
  <Field label="Pay" name="pay" />
</Dialog>
```

Main action first. The keyboard goes to `data-autofocus`, else the first field. Styles of the card
it was opened from do not reach inside. No dialog from a dialog. More than six fields: a page.

**`Popover`**: "How this works". `<Popover title="Your messages"><p>…</p></Popover>`. Two or three
sentences. It cannot stand inside a `<p>`. `isIconOnly` beside a title.

## Lists

**`RecordRow`** in a `RecordList`: people, applicants, sessions, roles, applications.

```tsx
<RecordList title="Waiting for you">
  <RecordRow
    href={href}
    picture={<Avatar name={name} />}
    title={name}
    detail={idea}
    value="To answer"
    valueTone="needs"
    count={unread}
    isCurrent={isOpen}
  />
</RecordList>
```

Two lines of text at every size; both are cut, never wrapped. One value at the edge: a time
(`shortWhen`, server only), an amount (`strong`) or what is asked of the reader (`needs`). One
`action` at most. `isInPlace` in a `SplitView`. `DateMark` is the picture of something with a day.

**`DataTable`**: five records or more, compared by the same facts. Staff and settings, mostly.

```tsx
<DataTable
  caption="Companies"
  rows={rows}
  rowKey={(row) => row.id}
  rowHref={(row) => href(row)}
  columns={[
    { key: "name", header: "Name", cell: (row) => row.name, onPhone: "title" },
    {
      key: "roles",
      header: "Roles",
      cell: (row) => row.roles,
      isNumber: true,
      onPhone: "value",
    },
  ]}
/>
```

On a phone a row becomes a record of the columns that have `onPhone`; the others are not shown.
Do not put it in something with `overflow: hidden`: its header would no longer stick.

**`RowSkeleton`** while a list loads. No `loading.tsx` in the `*-records` groups or for staff: a
refusal there must stay a real 404.

## Layouts

**`SplitView`**: a list and the chosen one, when people go from one to the next.

```tsx
<SplitView isOpen={isOpen} toolbar={tabs} aside={facts} list={<SplitList head={h1}>{rows}</SplitList>}>
  <SplitPane label="Conversation" back={{ href: '/messages', label: 'Messages' }}
    head={who} foot={<Composer … />} startAtEnd>{letters}</SplitPane>
</SplitView>
```

The chosen one is in the address, and `isOpen` says whether it is. On a phone the list is the page
and the chosen one covers the screen, without the bars. `aside` shows from 1200 only, so the same
facts need another way in. It is the only thing on its page. Messages use `Inbox`, built on it.

**`Board`** with `BoardCard`: things that move through stages. `columns={[{ key, title, count,
isYours, children }]}`. Six columns at most. It does not drag: moving is a button on the thing.

**`DocumentView`**: something to read or approve, with what belongs to it behind buttons.

```tsx
<DocumentView
  action={<Button variant="primary">Approve</Button>}
  note="Goes to one person."
  rail={[
    {
      key: "people",
      icon: "people",
      label: "People",
      count: 2,
      content: <People />,
    },
  ]}
>
  <Letter />
</DocumentView>
```

Four rail buttons at most, three on a phone beside an action. Each label is one short word.

**`StepView`**: one question on a screen: onboarding, a long form. Inside a `<form>`, so Enter goes on.

```tsx
<form onSubmit={next}>
  <StepView
    step={2}
    of={4}
    title="Where do you want to work?"
    live="38 jobs fit"
    back={<Button variant="ghost">Back</Button>}
    next={
      <Button type="submit" variant="primary">
        Next
      </Button>
    }
  >
    <Field label="City" name="city" />
  </StepView>
</form>
```

`live` only with a real number. The title is the page's h1.

**`ActionBar`**: the main action of a long page, last in its column. It keeps its own space, so it
covers nothing at the end. `isPhoneOnly` when a wide screen shows the action already. One a page,
and never with `DocumentView` or `StepView`, which have their own.

**`Segmented`**: two to four views of the same thing, always whole. **`Tabs`**: more, or with long
names; it scrolls and fades at the end that has more.

```tsx
<Segmented label="Show as" current={view} options={[{ value: 'list', label: 'List', href }, …]} />
```

With `onChange` instead of `href` it is a set of buttons, for a client part.

## Writing

**`Composer`**: the foot of a conversation. The parent holds the text and clears it after sending.

```tsx
<Composer
  label="Your reply"
  value={text}
  onChange={setText}
  onSend={send}
  isBusy={pending}
  sendLabel="Review reply"
  note="Nothing is sent until you approve it."
  error={error}
  assist={
    <Button size="sm" variant="ghost">
      Draft for me
    </Button>
  }
  limit={5000}
/>
```

Control or Command with Enter sends. `sendLabel` says what happens: "Send" only when it goes.

## Numbers

`Bars`, `ProgressRing`, `ProgressStrip`, `RangeBar`, `Sparkline`. Each says the same in words.

```tsx
<RangeBar label="Pay a year" low={24} high={32} marker={{ value: 28, label: 'You asked' }} format={lakh} />
<ProgressRing label="Fit" value={82} of={100} tone="green" />
<Bars label="Applicants by stage" items={[{ key: 'new', label: 'New', value: 24, isMain: true }]} />
```

Only numbers that exist; with none, leave the chart out. One colour a chart. Marigold means "needs
you" here too. `ProgressRing` text: four characters at most.

## Movement

`Enter` around what has just appeared, `useReorder` for rows that change places (`data-move-key` on
each), `SuccessMark` when something asked for is done. Times are `--fast`, `--menu`, `--enter` and
`--move`. Never for a page that was only opened. Reduced motion is handled.

## One message

**`StatusPage`**: not found, sent, done, failed. `title`, `art`, one sentence, one `action`, and a
quiet `other`. `tone="good"` draws the tick. In a card or a list use `EmptyState` instead.
