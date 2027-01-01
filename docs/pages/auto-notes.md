# Auto notes and quick paste (`auto-notes`)

**Address** `/setup/notes`, with `?view=quick` for the quick paste notes · **size** M · **phase** 6 · [parity.md](../parity.md#setup)

The texts that staff put into notes. The windows are `FormAutoNotes`, `FormAutoNoteEdit`, `FormAutoNoteControlEdit`, `FormAutoNoteResponsePicker`, `FormAutoNoteExport`; `FrmQuickPaste`, `FrmQuickPasteCat`
and `FrmQuickPasteNoteEdit`. Composing a note with them is a shared part (`web/src/app/AutoNote.tsx`).

**Status.** 2027-01-01. Built, but for what stands at the end.

| Auto notes | Rule | Read in |
|---|---|---|
| The tree | By the categories, which lie in each other; notes without one stand last. Collapse All closes them. A note changes its category in its own field; categories are in [Definitions](setup.md) | `AutoNoteL.FillListTree` |
| Procedure codes | Codes and ranges, tidied by the server; one of the list can be picked and is added. On arrival the note goes into the visit's group note, once | `FormAutoNoteEdit:195` |
| Prompts | A click puts one where the cursor was. Completed Procedures is built in, unless the practice has one by this name | `FormAutoNoteEdit:80` |
| Delete | Asked; fields of sheets that are filled from the note go with it | `FormAutoNoteEdit:160` |
| A prompt | Text with a usual text, one response, or several. Letters, digits, `_` and spaces in its name. One of a list can bring in another auto note | `FormAutoNoteControlEdit:230` |
| Import, Export | The file of the Windows app, each can read the other's. Chosen notes, with the prompts that they ask for. An export is entered in the audit trail | `FormAutoNoteExport` |

| Quick paste | Rule | Read in |
|---|---|---|
| The list | Categories and notes in their order, saved as a whole with each change | `FrmQuickPaste:330` |
| Abbreviation | Without `?` and `*`. One that another note has is asked about | `FrmQuickPasteNoteEdit:60` |
| Category | For which kinds of text it opens first | `FrmQuickPasteCat` |
| Alphabetize | A category by abbreviation or by note, asked | `FrmQuickPaste:240` |
| At a note | **Insert** at the field, or `Ctrl+Q`: opens at the first category for this kind of note, else at the first of all. A click or Enter puts one in at the cursor, in place of what is selected. What is typed in the search is looked for in all categories. `Ctrl+D`: the practice's day | `FrmQuickPaste`, `TextRich:1300` |
| `?` and an abbreviation | Becomes the text as soon as it stands by itself, a full stop may follow; also in a text that is pasted. Only the categories for this kind of note count, and where there is none the first of all. `Ctrl+Z` brings the abbreviation back, and it stays | `TextRich:1042`, `QuickPasteCats:108` |
| Where | At every note (`kind` of `NoteField` says what it is about) in the fields of a sheet and in the cells of the ortho chart, where the menu of the page has both. Not in a patient's hands, nor where a text is none of a note, such as an address | `EnumQuickPasteType` |

**Operations:** `createAutoNote`, `getAutoNote`, `updateAutoNote`, `deleteAutoNote`, `importAutoNotes`, `getAutoNoteControl` and its three saves, `logAuditLines`, `getAllQuickPasteNotes`, `setQuickPasteNotes`.
**Permission:** `AutoNoteQuickNoteEdit`; without it one may look at everything.

**New:** below a note stands how it will read, with the first answer of each prompt.

## What is missing

| What | Why |
|---|---|
| The practice's own words for the spell check (`FormSpellCheck`) | The browser checks the spelling, with a list of words of its own for each person. What the practice has stays, for the Windows app |
| Which categories are open, kept for each person | They are all open when one comes |
