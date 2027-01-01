# Setup and Definitions (`setup`, `definitions`)

**Address** `/setup`, `/lists`, `/tools`, `/setup/definitions/{Category}` · **size** M · **phase** 6 · [parity.md](../parity.md#setup)

All settings on one page, and the lists of words. The windows are the menus Setup, Lists and Tools, `FormDefinitions`, `FormDefEdit`, `FormDefEditBlockout` and `FormDefEditImages`.

**Status.** 2027-01-01. Built: the page with its search, Definitions, and of [Setup of appointments](setup-appointments.md) Operatories. The other pages follow one after the other.

## The page

- The old groups with the old names in the old order, as cards. What isn't here yet says "Windows app", what stands somewhere else says where.
- **Find a setting** is on every page of Setup. It looks in the names, in the place, and in what is said about it, and has the categories of Definitions too. What is typed on the page
  meanwhile stays.
- At the left of a page stands what else is in its group, with the way back to all of Setup.

## How a list of settings works

The same for all of them (`EditList.tsx`, `RecordPanel.tsx`).

| To do | How |
|---|---|
| Change a word | Click on it, type, Enter. Escape leaves it as it was |
| Color, Hidden | They count at once |
| Order | Drag the row at its handle; or `Alt` and the arrow keys there |
| Everything else | A click on the name, or **…**, opens the panel with all fields |
| Two people at once | Before a save the row is read. When somebody else has changed the same field, nothing is written and the page says so |
| What uses it | The server asks, in the words of the Windows app; nothing is saved without the answer |

## Definitions

| Rule | Code |
|---|---|
| 46 categories by name, with the words of the Windows app about each. Rows of the program's own (colors) only change their color | `categories.ts` |
| A value that can only be one of a few is chosen, not typed: + - dp, E C CE, N, X, D R, the uses of a commlog type. One from elsewhere stays to be seen | `definitions.ts` |
| An adjustment type's + or - never changes after it is made, as it is in the balances of all patients. Default % from 0 to 1,000 | `definitions.ts` |
| Image categories: of Patient Pictures, Statements, Tooth Charts, Treatment Plans, Payment Plans, Claim Attachments, Lab Cases, Auto Save Forms, Task Attachments and Claim Responses one category can have one. New: the panel says which category has it now | `definitions.ts`, `DefinitionPanel.tsx` |
| Auto note categories: the parent can't be the category itself nor one below it | `definitions.ts` |
| The last one that isn't hidden stays in the categories that need one | `definitions.ts` |

**Operations:** `getDefinition`, `createDefinition`, `updateDefinition`, `deleteDefinition`, `setDefinitionOrder`, `setImageCategoryShownForClaimAttach`; the rows come with `getReferenceData`.
**Permission:** `DefEdit`; without it one reads.

## What is missing

| What | Why |
|---|---|
| Single settings among what the search finds, to change them there | They come with Preferences |
| Merging two billing types or image categories | It belongs to Tools and comes with them |
