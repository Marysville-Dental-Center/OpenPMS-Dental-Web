# Setup, Definitions and Preferences (`setup`, `definitions`, `preferences`)

**Address** `/setup`, `/lists`, `/tools`, `/setup/definitions/{Category}`, `/setup/preferences/{Page}` · **size** M · **phase** 6 · [parity.md](../parity.md#setup)

![Setup: all settings on one page, with a search](../images/page-setup.png)

All settings on one page, and the lists of words. The windows are the menus Setup, Lists and Tools, `FormDefinitions`, `FormDefEdit`, `FormDefEditBlockout` and `FormDefEditImages`, `FormPreferences` with its pages, `FormLanguagesUsed`, `FormLanguageAndRegion` and `FormRecurringChargeFailEmailTemplate`.

**Status.** 2027-01-01. Built: the page with its search, Definitions, Preferences, and a part of [Setup of appointments](setup-appointments.md), and [Security](security.md). The other pages follow one after the other.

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
| Two people at once | Before a save the row is read. When somebody else has changed the same field, nothing is written and the page says so. On a page that stays open (`useTyping` in `draft.ts`) what only one of the two has changed goes together by itself; where both have, it is said before anything is written, and saving again puts one's own in place of theirs |
| What is sent | Only what somebody has changed, never what the page happened to show. What the server takes only as a whole goes as it is at that moment |
| Delete, merge | What goes is what the question was about: where a colleague has changed it while the question stood, nothing is done and the page says so |
| What uses it | The server asks, in the words of the Windows app; nothing is saved without the answer |

## Definitions

| Rule | Code |
|---|---|
| 46 categories by name, with the words of the Windows app about each. Rows of the program's own (colors) only change their color | `categories.ts` |
| A value that can only be one of a few is chosen, not typed: + - dp, E C CE, N, X, D R, the uses of a commlog type. One from elsewhere stays to be seen | `definitions.ts` |
| An adjustment type's + or - never changes after it is made, as it is in the balances of all patients. Default % from 0 to 1,000 | `definitions.ts` |
| Image categories: of Patient Pictures, Statements, Tooth Charts, Treatment Plans, Payment Plans, Claim Attachments, Lab Cases, Auto Save Forms, Task Attachments and Claim Responses one category can have one. New: the panel says which category has it now | `definitions.ts`, `DefinitionPanel.tsx` |
| Image categories: whether one shows when images are attached to a claim counts at once, of a new one with its first save. It needs `Setup` too | `ClaimAttachImageCats`, `DefinitionPanel.tsx` |
| Auto note categories: the parent can't be the category itself nor one below it | `definitions.ts` |
| The last one that isn't hidden stays in the categories that need one | `definitions.ts` |

**Operations:** `getDefinition`, `createDefinition`, `updateDefinition`, `deleteDefinition`, `setDefinitionOrder`, `setImageCategoryShownForClaimAttach`; the rows come with `getReferenceData`.
**Permission:** `DefEdit`; without it one reads.

## Preferences

Each setting stands once, in `preferences/pages.ts`, with its name in the database, the words of the Windows app and its limits. Everything else is made from that list.

| Rule | Code |
|---|---|
| What one changes turns blue and says what it was. One **Save** for all pages, as in the window, and only what was changed is sent, each with what stood there before | `edit.ts` |
| Somebody else has changed the same setting meanwhile: whose value counts is asked. Settings that only they changed stay theirs | `edit.ts`, `usePreferences.ts` |
| A value that was wrong before and nobody touched stops nothing. What is wrong is named at the foot, with the way to its page | `edit.ts` |
| Settings that are turned on with a warning (procedure locking, estimates for backdated procedures, signals turned off) ask the same as before | `pages.ts`, `edit.ts` |
| What a setting can also do to what is there already is asked after the save: locking the times of all appointments, the assignment of benefits, the standard fee and the COB rule of all plans, the old default note on unsaved treatment plans | `usePreferences.ts` |
| The phone numbers' own table is filled before it is turned on | `usePreferences.ts` |
| What depends on a feature (clinics, super families, Enterprise, a reporting server) shows with it only | `pages.ts` |
| What the Windows app says about a setting when one points at it (the blue "i") opens below it with the button at its end, and the search looks in these words too. They are loaded by themselves, after the page | `infos.ts`, `infos.data.ts`, from `PrefInfos.xml` |
| The setups of the Unscheduled List and the Planned Tracker (`FormUnschedListSetup`, `FormTrackNextSetup`), the days that stand there at first, are a card of Preferences > Appointment | `pages.ts` |
| The search finds single settings; on a page of Preferences they can be changed there | `edit.ts`, `pages/preferences.tsx` |
| It finds the fields of the other pages too, those of card processors and program links, and what the server keeps (`getSettingsCatalog`), some also by their old words. Who may not change one reads which permission that needs. A test holds the list to what stands on the pages | `finds.ts`, `finds.data.ts`, `finds.test.ts` |
| Where the window had a button to another window, a line leads to that page | `pages.ts` |
| Below the run time of the claim snapshots stands whether it counts with the trigger that is chosen, and how the server's job went for those with Workflow Setup (`listWorkflowJobs`) | `Snapshots.tsx`, from `DataJobs.cs` |

**Operations:** `savePreferences`, `getSettingsCatalog`, `listAllergyDefs`, `lockAllAppointmentTimes`, `setAllInsPlans`, `listInsPlansShown` (how many plans there are), `setAllInsSubsAssignBen`, `replaceTreatPlanNotes`, `rebuildPatientPhoneIndex`.
**Permission:** `Setup`; `InsPlanChangeAssign` for all plans at once; without `Setup` one reads.

## What is missing

| What | Why |
|---|---|
| Preferences: Server Connections | The Windows app reaches the database by itself; the web app only reaches the server |
| Preferences: Sync code for CEMT, Automatically submit unhandled exceptions, save signed Payment Plans, Canadian lab estimates | They belong to another program, do nothing, or are for Canada only |
| Preferences, Enterprise: DBM Skip Check Table, DBM Disable Optimize, Update alter large tables directly, Update Streamline Password, Disable setting SQL global variables, Aging Report Show Age Pat Payplan Payments | How the Windows app treats the database itself, and how it updates; the last one is only shown there |
| Preferences: whether this computer keeps a copy of the schedule | It is a file of the Windows app on that computer |
| Preferences: Edit Template's tags and default text | With the e-mails (Setup > Manage > E-mail) |
| Merging two billing types or image categories | It belongs to Tools and comes with them |
