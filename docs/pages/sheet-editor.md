# Sheets: the list of layouts, and the editor (`forms-setup`, `sheet-editor`)

**Addresses** `/setup/forms` (the list) and `/setup/forms/sheets/{SheetDefNum}` (the editor) · **size** M and L · [parity.md](../parity.md#setup)

The windows are `FormSheetDefs`, `FormSheetDef`, `FormSheetDefEdit` with `SheetEditMobileCtrl`, the windows `FormSheetField…`, `FrmSheetFieldGridType`, `FormSheetDefDefaults`, `FormSheetTools` and
`FormSheetExport`. A *layout* is what the program calls a sheet def: where each field stands. A *sheet* is one that was filled from it.

**Status.** 2027-01-01. Built are part 1, the list, of part 2 the measure and the browser's print, part 3, [the layout's own properties](#the-layouts-own-properties), part 4, [words, lines and pictures](#by-mouse-and-by-keyboard), part 5, [forms](#tab-key-required-fields-groups), part 6, [languages](#languages) and [phones](#on-a-phone), part 7, [tables and drawings](#tables-and-drawings), and part 8, [files](#files) and [defaults](#defaults); what of them still waits stands [there](#the-list) and [there](#the-same-on-the-screen-and-on-paper). [What was open is decided](#decided).

## The parts, in order

Each is of use by itself.

| | Part | What one can do with it |
|---|---|---|
| 1 | **The list** | See every layout by its kind; rename, copy, delete one's own; see what uses it; see how it looks |
| 2 | **One measure for all** | No page of its own. The editor, filling and print get the same lines and heights ([below](#the-same-on-the-screen-and-on-paper)). The editor is built on it |
| 3 | **Properties** | Name, font, size of the page, across or upright, pages, lock date, images. The [layout's own](#the-layouts-own-properties), without touching a field |
| 4 | **Words and lines** | Printed text, fixed text, lines, frames, pictures: placed, moved, aligned, copied, undone. Enough for labels, letters, slips |
| 5 | **Forms** | Text to fill, check boxes and their groups, lists, signatures, required fields, order of the Tab key. Enough for consents, medical histories, exams |
| 6 | **Languages and phones** | A layout in several languages; the order and the captions on a phone |
| 7 | **Tables and drawings** | Tables of statements, treatment plans, payment plans; tooth chart and legend; the inserter barcode; the charts of a screening |
| 8 | **Files and defaults** | Import and export of a layout as a file; which layout is the usual one, also by clinic |

A layout with something of a later part opens from part 4 on all the same. What can't be changed yet shows at its place, can't be moved by chance, and is saved as it is.

**Not in this editor:** the layouts of the Chart module. They arrange a window of the Windows program and no paper. The list has them and says so. **A dashboard** opens here from [its own list](#dashboards).

## The list

Built, in `web/src/modules/setup/sheets`. Two lists, each by kind and then by name: **your own layouts**, and **the built-in ones**.

| Old | New |
|---|---|
| Two lists beside each other, and the filter by kind | One below the other on one page, with one filter for both, and a search in one's own |
| New | **Add**: the kind, which brings its name and its paper as the program begins one, then the layout opens |
| Copy, of a built-in one | Waits for the server: [S1](#what-the-api-lacks). Until it gives their fields, the page says that the Windows app can |
| Duplicate | **Copy**. It gets the name with a 2 behind it, as there. All fields go along, in each language, whatever kind they are |
| Double click | The panel of the layout, with **Edit** |
| Defaults, Tools | **Defaults** and **Import** above the list, **Export** in the menu of a layout: [files](#files), [defaults](#defaults) |
| The layouts of the dashboard | Left out, as there. They have [a list of their own](#dashboards) |

**A layout's panel** has its name to change, its kind, page, font, number of fields, languages, whether it has a layout for phones, and **In use by**. An older layout without a name shows as "(no description)".

**Preview** is the layout as the web server prints it, with the name of each field in its place: `GET /app/papers/SheetDefs/{SheetDefNum}`. So it isn't a second drawing, and it has nobody's data. In the editor it is that of the language that one looks at, as it is saved.

**Texts that don't fit.** A fixed text that is too long for its place is cut off on paper, and nobody sees it in the list of a program. So once the list stands, every layout is measured, and says "2 texts don't fit". The panel names them, with the language and how many lines are missing,
and also the fonts for which the web server takes the nearest one. Counted are fixed texts that don't grow, as they stand: what the words in brackets become can be longer.

**In use by** says before one deletes what the layout is for:

| Use | Read from | Prevents deleting |
|---|---|---|
| The default for statements, invoices, receipts, limited statements, prescriptions, treatment plans, the Chart | `Prefs` | Yes |
| A clinic's default for prescriptions, treatment plans, the Chart | `ClinicPrefs` | Yes |
| The slip of a referral source, of a laboratory | `Referrals`, `listLaboratories` | Yes |
| An automation that prints or shows it | `Automations` | Yes |
| The forms that patients are asked to fill on a shared device | Nothing says it beforehand ([S4](#what-the-api-lacks)); the refusal does | Yes |
| The usual label of a patient | `Prefs` | No: the built-in one is used then |
| Templates of payment plans | `listPayPlanTemplates` | No: they go back to the default layout |
| Payment plans | Nothing says it beforehand (S4) | No: the same |

`deleteSheetDef` decides. What its refusal names (`UsedBy`) is shown in the same words. **E-mails and text messages name no layout:** a message has its own text. What sends or shows a form by itself is an automation, which is in the list.

**Run on the API's trial server:** both lists and the panels, rename, copy, a new one, delete and the refusal with what uses it; in the editor each thing that is set, looked at again after loading anew, steps undone after a save, and two people at one layout. **Not yet run there:** what the server says of each kind (S2), so adding printed fields and what is filled in, and the preview.

**Not here yet:** eForms, Letters and the Questionnaire. Each says so at its place.

## What the API has for each part

| Part | Operation | What lacks |
|---|---|---|
| 1 | `getReferenceData` (`SheetDefs`), `getSheetDefWhole`, `saveSheetDef`, `deleteSheetDef` (`Setup`, `If-Match`) | The built-in layouts with their fields: [S1](#what-the-api-lacks) |
| 2 | | The font files themselves, for the screen: S3 |
| 3 | `saveSheetDef` | |
| 4 | `saveSheetDef`; `listPracticeFiles`, `getPracticeFile`, `uploadPracticeFile` with `SheetImages` | Which fields and words each kind of layout knows: S2 |
| 5 | The same; lists `AutoNotes`, `AllergyDefs`, `DiseaseDefs` | S2, with the values of check boxes that belong together |
| 6 | The same; the preference `LanguagesUsedByPatients` | |
| 7 | The same | S2, with the tables, their columns and widths |
| 8 | `saveSheetDef` for an import; `savePreferences`, `setClinicPrefs` | |

`saveSheetDef` takes the whole list of fields. A field with its number keeps every member that isn't sent, one without a number is new, one that is left out is deleted. So the page sends **of a stored field only what was changed**.

### What the API lacks

S1, S2 and S4 are rows in [parity.md](../parity.md#operations-that-are-missing).

| | Needed for | Proposed |
|---|---|---|
| S1 | To look at a built-in layout and to copy it. `fillSheet` with `BuiltIn` answers a sheet that is filled, with today's words in the place of those in brackets, and lacks some kinds | One read for a kind of sheet: its built-in layouts, each with all fields as `getSheetDefWhole` has them, and S2 |
| S2 | What one can choose from when a field is added: printed fields, fields to fill, check boxes with their values, tables with their columns, special fields with their sizes, the words in brackets, each by the kind of sheet. They stand in the program only (`SheetFieldsAvailable`, `EnumStaticTextField`, `SheetUtil.GetGridsAvailable`) | In the same answer. The page holds no list of its own, which would be old with the next version |
| S3 | The server's own letters on the screen, and a layout on paper that isn't saved yet | Of the web server, not of the API: the fonts that it draws with; and the preview of the list also as a `POST` with the fields |
| S4 | In how many payment plans a layout is chosen, and whether patients are asked to fill it on a shared device | One more member of `getSheetDefWhole`, `UsedBy`, as the refusal of `deleteSheetDef` has it, with the number of each |

## The same on the screen and on paper

The program's own rule: a field's place is in hundredths of an inch, its font in points. Everything else follows from how a text is broken into lines and how high a line is. **One place in the page works that out, one on the server, and one list of cases holds them together.**

| What | Where |
|---|---|
| Lines of a text, its height, growth, page ends, where each line stands | `web/src/app/sheets/letters.ts` and `measure.ts`, for the list, the editor, filling and the browser's print |
| The same for PDFs | `crates/paper` |
| Widths of letters, heights of lines, which font stands for which | `web/src/app/font-measures.data.ts`, numbers only. `tools/font_measures.py` makes it from the fonts of the server, `crates/paper/src/fonts.rs` and `crates/web-server/src/papers.rs`; nobody types one |
| The letters themselves | The computer's own Arial, Times New Roman, Courier New and Calibri, which are as wide as the server's fonts. Later the same files, from the web server (S3) |

| Who uses it | |
|---|---|
| The browser's print (`usePrintSheets`): labels, cards, letters, routing slips | Built. A sheet that grows over its page now goes on on a second one |
| The list of layouts: texts that don't fit | Built |
| The editor | From part 4 on |
| Filling a sheet (`web/src/modules/forms/fill`): the lines, the size of the letters and what moves | Built ([how](form-fill.md#the-paper)) |

The rules, as `crates/paper` has them:

- **A line** is as wide as the field less a third of the letters' size, and each letter counts 3 percent more there than it is drawn, as on the Windows app's paper. Lines break after a space or a hyphen, by the widths of the font's design and without kerning. A word that is longer than a line is broken anywhere.
- **Heights:** each line is the font's line height; below the last one an eighth of the letters' size. Tabs every 50.
- **On paper** the letters are 100 / 96 larger than what was measured on the screen, and a field's room is 4 percent larger with them.
- **Each line is drawn by itself** at the place that was worked out. The browser never breaks a text again. Only the field in which somebody types now is broken by the browser; when one leaves it, it is drawn as all others.
- **A signature box** that the end of a page would cut goes to the next page, with everything below it. On a page that lies on its side it stands lower there than it has to, as the program counts the pages by the longer edge here. On a paper that is always one page it stays.

- **A text without room** ends at the foot of its field, in the browser's print as in the web server's PDF and in the Windows app, and never without a word: [which texts are set smaller, refused or asked about](../web-server.md#papers)
  is one rule (`whole.ts`, `laidOut` in `measure.ts`). The page asks **before it prints**, once for all sheets of a print, and names the fields.
- **A line without height** just at the end of a page belongs to that page.

**Why not one program for both?** `crates/paper` could run in the browser as WebAssembly. Then the page's rule for scripts (`script-src 'self'`) would have to allow it, every build would need the Rust tools, and the page would be larger by the fonts' reading. And asking the server for
each letter that is typed would be slow. Two programs with the same cases are less to carry.

**How it is proved:**

1. `crates/paper/tests/cases.json`: layouts with texts, fonts, growth and pages, each with the lines and places that come of it. `crates/paper/tests/cases.rs` works them out on the server's side, `measure.test.ts` on the page's. Both must come to the same **to a hundredth of an inch**. Only the
   Rust test writes what is expected (`PAPER_CASES=write`), and then one sees what changed.
2. `measure.test.ts` also has the places that `crates/paper/tests/papers.rs` works out by hand, and checks that the numbers name the fonts and heights of the sources.
3. GitHub's run compares the numbers with the real font files (`--check --all`). Liberation's are made from them. Carlito's widths are those of Calibri so far, and the file says so, also that its heights are to be proved.
4. **The yardstick is the real drawing.** `GET /app/papers/SheetDefs/{SheetDefNum}` draws a layout with the name of each field in its place, as it prints. The look takes three layouts (a letter with a growing text, a form with check boxes, a label) in the editor and
   as this PDF, in the same size, and lays one over the other. The same for a filled one: the page that fills it, and `GET /app/papers/Sheets/{SheetNum}`. What is off by more than a letter's stroke is a fault.
   Done by hand on 2027-01-01 on a real web server with its fonts, with a letter, a form with boxes and a label: each line of each text stands on the other to a letter's stroke, in all fonts, sizes and alignments that were tried, and a text that grows moves what is below by as much as the card says. So does a routing slip as the browser prints it.
   **A sheet that is being filled does not fit yet:** there the browser still breaks the lines, at other places than the paper. That is the [last step](#the-same-on-the-screen-and-on-paper) of the table above.
5. A letter, a consent and a label that the Windows program has printed, with invented data, are compared once by hand. `crates/paper` names what such a print has to settle, as where a tab stands and whether a line breaks after a hyphen.

## The editor

**Built so far** (`web/src/modules/setup/sheets/editor`): the page with the paper, on which every field of a language shows at its place, the layout's own properties, steps that are undone, saving, and two people at one layout. Fields of every kind that the page knows are chosen, moved, lined up, copied and deleted. What they have can be set too.

Left the layout on its paper, as large as there is room; at the right the field that is chosen, and the list of all fields. On a narrow window the right part is a panel. It needs `Setup`; without it a layout can be looked at.

### The layout's own properties

| Property | Rule |
|---|---|
| Description | Needed, 255 letters. For an exam without `:` and `;`, as letters name it with them |
| Kind | Chosen once, for a new one. It never changes (`type_fixed`). Beside it the number of the revision |
| Font and size | The usual ones for new fields. From 2 points. A font that the server lacks is marked, and what stands for it is said |
| Width, height, landscape | 10 at least, and no lower than the lowest field; the page says how high it has to be. An old layout with a field below its paper can still be changed in all else |
| Pages | 1 to 10, and always 1 for a kind that print never makes two of. One is taken away only when nothing stands on it, in any language. How much room they have and where they end says `measure.ts`, as the print makes them |
| Use Mobile Layout | Patient forms, medical histories, consents and exams. Turned on, every field needs its caption; those without one are named |
| Bypass the lock date; Save to Images with its category | As they are. The second only for kinds that are kept |
| All letters smaller | Half a point less for all texts, not below 2. One step to undo |

### The fields

| Kind | What one sets beside place and size | Parts |
|---|---|---|
| Printed field (`OutputText`) | Which value; font, size, bold, alignment, color, growth; locked; caption on a phone | 4 |
| Fixed text (`StaticText`) | The words, with words in brackets from a list; font and so on; growth; locked; on a phone or not; payment option on a statement | 4 |
| Line, frame | Color; a line's width and height can be 0 or below it | 4 |
| Picture (`Image`), patient's picture (`PatImage`) | A file of the practice, with its sides kept in proportion; a category of images | 4 |
| Text to fill (`InputField`) | Which value, or a name of one's own (`misc`) with its reportable name, or an auto note; font, growth; required; order; caption | 5 |
| Check box | Which value; its group; required; order; reportable name; caption of the group and of the box. For a medical history an allergy or a problem with Yes or No. For a screening a procedure | 5 |
| List (`ComboBox`) | The choices, in their order, or one of the known lists. None can have `;` or a vertical bar in it, as they are stored with these between them. Order; reportable name; caption | 5 |
| Signature | A name; required; by a button; only for providers. Not required and for providers only at once | 5 |
| Header on a phone | Its words | 6 |
| Table, special field, screening chart | Which one. Its columns and their widths are the program's; growth where the program allows it | 7 |
| **Anything else** | Nothing. It stands there as "Kept as it is", with its kind | |

**What is offered** depends on the layout's kind, as in the program: a label has no signature, a deposit slip no list, only a treatment plan has the practice's signature.

### By mouse and by keyboard

Everything that the mouse can do has a key. A screen reader hears the field's name, kind and place, and after each move the new place.

| | Mouse or finger | Keyboard |
|---|---|---|
| Go to a field | Click | Tab and Shift+Tab, from top to bottom; or in the list |
| Choose several | Ctrl and click; a frame drawn from an empty place | Ctrl+Space adds or takes away; Shift with the arrows in the list; Ctrl+A all |
| Move | Drag | Arrows by 1, with Shift by 10 |
| Size | One of eight handles | Alt and the arrows, with Shift by 10 |
| Exact place | | The four numbers at the right. They hold for several fields too: what is different stays empty |
| Add | A button, then a click where it goes | The button, then Enter: in the middle of what is in view |
| Go through the list | Click, with Shift to this one, with Ctrl one more | The arrows, with Shift several |
| Copy, cut, paste | The buttons | Ctrl+C, Ctrl+X, Ctrl+V. Also from one layout to another. A paste goes 10 further right and down each time |
| Put down what was copied | Alt and click, as often as one likes | |
| Undo, redo | The buttons | Ctrl+Z, Ctrl+Y |
| Delete | The button | Delete. No question, as it can be undone |
| Open what one sets | Click: it stands at the right | Enter |
| Out of it all | Click on an empty place | Escape |

- **Pictures that cover the page** are chosen in the list or with Tab, so that they don't take every click. So is what lies under another field.
- **A new picture** (.png, .jpg, .gif, .bmp) goes from this computer to the practice's pictures (`uploadPracticeFile`) and stands in its own size, or as large as the page allows. One of the same name with other content is refused: sheets that were filled show the one that is there. Width and height keep its shape while one types, unless one doesn't want it.
- **A field of an exam sheet**, at the words in brackets of a patient's or a referral letter: one chooses the exam and its field, and the letter has what the patient's last exam of this kind has there.
- **An allergy or a problem that the practice's list lacks**, as in a layout that came with the program or from a file, is marked "(missing)", and a button adds it to the list (`AllergyDefEdit`, `ProblemDefEdit`).
- **A built-in layout** is opened from its list to look at: on its paper, with all its fields, and nothing of it can be changed. **Copy this layout** makes one of the practice's own. It comes with a server that says what each kind of sheet has (S2).
- **Fit height** and **Fit width** make the place of a fixed text as small as all its words allow on paper, at the width or the height that it has. Words in brackets count as they stand.
- **Mouse and keys** above the paper lists what no button says.
- **Show** takes kinds of fields out of view while one works on others that lie on or under them. It changes nothing of the layout, and what one adds, or goes to from a list, is in view again.
- **With Alt** one drags freely, without helping lines and grid.
- **What is added:** fixed text, lines, frames and pictures at any time. Printed fields, and the words in brackets for a fixed text, come from the server (S2); until it says them, the page says that they come with its next version.
- **How far a text grows** on paper shows at the chosen one, with what it pushes down: measured with its words and without them (`growth.ts`).
- **Alignment** for two or more: left, center, right, top, middle, bottom; the same width or height; equal distances. Two fields that would lie on each other are refused, and said.
- **Helping lines** show while one drags, where an edge or middle is at that of another field, and the field stays there for a moment.
- **The inserter's barcode of a statement** needs a clear place around it, or a machine doesn't read it. When something lies on it, lines and pictures too, Save asks first and names it.
- **A grid**, off or from 10 to 100, as now. It pulls while one drags, and never moves what one doesn't touch.
- **Undo:** each thing that one does is one step, also a drag, a paste of twenty fields or a change for all. At least 100 steps, until one leaves. It covers the layout's own properties too. What was chosen comes back with it.

### Growth and pages

| | |
|---|---|
| None | The text ends at the field's foot. The editor **marks a text that is too long for its field** and says how much is missing: a sentence of a consent that is cut off is the worst that can happen here |
| Down, pushing what it meets (`DownLocal`) | The text grows, and what is in the way goes down, with what stands beside it |
| Down, pushing everything below (`DownGlobal`) | |
| Fill kinds | Only in layouts of the Chart. They stay as they are |

- **On paper:** the preview of the list stands in the editor too, once it can draw what isn't saved (S3).
- **Try it:** each growing field can show three, ten or thirty lines of made-up text, and the page shows what moves. Nothing of it is saved.
- **Page ends** are drawn where print makes them: a single page to its edge, several with 40 above and 60 below. A signature box never lies across one.
- **Kinds with one page only** (labels, prescriptions, deposit slips, checks) have no page ends, and say when a field lies outside.

### Tables and drawings

The program draws these by itself, and the server says what each is like (S2).

- **A table** shows its columns on the paper, and beside it with their widths, to be read. Its width and its height are the program's. It grows with its rows; another growth can be chosen only where the program allows it.
- **The tooth chart** is drawn in its own shape in the middle of its frame, whatever the frame is; **Its own shape** makes the frame so. Its legend keeps its size, and is printed in the middle of the page wherever it stands.
- **The inserter's barcode** of a statement is a special field. What lies on it is said like everything that prints on something else.
- **The two charts of a screening** stand once in each language, with permanent or primary teeth.

### Languages

The usual fields have no language. A further language begins as a copy of all of them, and then each is a field of its own.

- **Change matching fields too** is on at first, as now: a field that is the same in another language (name, place and value) goes along when it is moved, sized, changed or deleted in the usual one, and what is added there comes to the others too.
  The page says beforehand how many go along, and afterwards how many did. **Only from the usual language:** what one translates stays in that language. Captions for phones are words, so each language keeps its own.
- **Which languages:** those that the practice has set up for its patients. They are in the menu **Languages**, to add and to take away.
- **In another language** a card names the fixed texts that are still those of the usual one, and the fields that stand only there, with a button that copies them.
- A language is taken away with all its fields, after a question that counts them. That can be undone.

### On a phone

For patient forms, medical histories, consents and exams. A list and no paper: headers, and under them the fields with their captions, in an order of their own.

- **Paper** and **Phone** are two views of one layout. What is chosen in the list is set beside it, as on the paper.
- Moved by dragging, or with Alt and the arrows. **As on the paper** puts them in the order of the Tab key; what has none comes first and is marked until it is moved. The other languages follow, field by field, where matching fields go along.
- Boxes that belong together are one entry: of a group one can be checked, of boxes with one caption and no group several. A medication's box shows with its field, and not by itself. Fixed text is there when its card says so.
- **A new field** gets its place at the end with the save, where the layout has an order at all. An old layout without one keeps none until somebody moves something.
- **Use Mobile Layout** can be on only when each entry has its caption. What lacks one is named, and a click goes there.

### Tab key, required fields, groups

- **Order:** a mode in which one goes through the fields by click or Enter and they count 1, 2, 3. The numbers that are there stand until somebody changes them. A field that gets a number pushes the others on. Without a number it comes after all others, from top to bottom.
- **Required** for text, boxes of a group and signatures, as in the program. Not for lists, nor for a box of the program's that stands alone. Of boxes that belong together all or none: the page sets them together, so nobody can make a half one.
- **Groups:** boxes of one value belong together by the value; `misc` boxes by the group's name. When one is chosen, the others of its group are marked on the paper. The group's caption is one for all. A box that joins a group takes
  over what the group has alike. Capitals make no difference in a group's name.
- **Each box is added by itself**, with the value that it stands for: "Gender: Male", then "Gender: Female".
- **The choices of a list** are written one by one and moved up and down, or taken from one of the program's lists. A list's name decides what filling makes of it, so an old one keeps its own.

### Who signs

At a signature box one sets who signs there: the patient, the dentist, a witness or the staff. It is kept in the box's name for reports, as the ending `_dentist_signature`, `_witness_signature` or `_staff_signature`; what stood before it stays.
Two or more boxes of which none is the practice's are named under **To look at**: the patient will be asked to sign all of them. It holds nothing up.

### What is checked before it is saved

With a list of everything that is wrong, not one after the other, and a click goes to the field. Nothing is taken away without a word. **What has stood there for years holds nothing up:** a rule counts for a field
that is new or was changed.

**Only said, and never refused** ("To look at", while one works): two fields that lie on each other, as they print on each other, as soon as one of them was placed. Both are marked on the paper. Of a fixed text its letters count and not its whole place;
lines, frames and the practice's pictures aren't meant. And a treatment plan without a place for the patient's signature, which is said once more with the save.

| Kind | Rule |
|---|---|
| Every layout | A width and height for each field, but for lines. A name where the kind needs one. Inside the page |
| A box for an allergy, a problem, a medication, and a field for a medication | Once in each language. Where there are boxes for medications, each field has its own |
| `State` and `StateNoValidation` | Not both |
| Treatment plan | In each language one signature box at most for the patient, and one at most for the practice. Its main table can't be taken away. With none for the patient it can be saved: once, when its fields were changed, the page says that this plan can't be signed |
| Payment plan | One signature box at most |
| Statement | The inserter barcode is free of other fields; one can save all the same |

The same field twice is asked about when it is added, and can be wanted.

**Public health.** While a practice hides that feature, its fields are taken out of a patient form when it is saved, in every language, as the program does it. `saveSheetDef` doesn't, so the page does, and never without a word: it names them before, once, and says it again with each save that
takes some out. That is a step like any other, so Undo brings them back.

## Built-in layouts

A built-in layout is part of the program. It can be looked at, and nothing in it can be changed, moved or deleted; it has no number. **Copy** makes one of one's own, with every field, in the usual language, as revision 1. Of some kinds the practice's own layout then takes
its place by itself: the first by name. For statements, prescriptions and treatment plans it is chosen under Defaults. The copy says which of both it is.

The built-in medical history is a pattern: it names allergies and problems that the practice may not have. After copying, the page says which.

## Files

A layout goes into a file and comes from one in the form of the Windows app (XML), so that either app reads what the other has written.

- **Export** is in the menu of each layout. Pictures don't go with it, as in the Windows app; the page names them.
- **Import** says what is in the file before anything is saved: the kind, how many fields and languages, which pictures it needs, and what can't be taken over. It always becomes a new layout, and opens.
- An image category is a number of one practice. It stays only where that number is an image category here too.
- A dashboard is refused, as there. So is a file that was cut off.
- A layout from before the program kept the day stays an old one (`IsCopyWithoutDate`). One without colors is black.
- **The web server's rules for the page** let nothing read text as markup for which the page's own code doesn't vouch (Trusted Types), and the browser's reader of XML counts as such. `rootOf` in `app/xml.ts` vouches for what it reads, [for all pages](../decisions.md#34-who-vouches-for-text), and gives out only the elements.

## Defaults

Which layout is taken when nobody chooses one: for statements, invoices, receipts, limited statements and the patient's label for the whole practice; for prescriptions, treatment plans and the Chart of the Windows app also by clinic.

- A clinic has **As the practice**, and what it has. Choosing for it what the practice has anyway is the same, and is stored as such.
- What one has chosen for several clinics is saved together, the practice first. Only what has changed is sent, each with what stood there when the panel was opened. If somebody else has changed it meanwhile, nothing is written over: the panel says so and names what stands there now, and only the next save puts one's own in its place.
- A layout that is gone stands there as "(missing)" until another is chosen.

## Dashboards

What stands beside the pages of a patient is a layout too, of the kind `PatientDashboardWidget`. Its list is `/setup/forms?view=dashboards`, and **Edit** there opens it here.

- **What can stand on one:** text, the patient's picture, the appointments, the insurance of the patient and of the family, the tooth chart and its legend, lines and frames. Each has the size that one gives it. The server's answer about a kind of sheet says nothing of these fields, so the page has this list itself (`dashboard.ts`).
- **What it doesn't have:** pages, landscape, languages, a phone layout, the order of the Tab key, a lock date, growth, a preview. It is for the screen, and nothing is filled in.
- **Import and Export** stand at the list of dashboards, in the same files as for sheets. What no dashboard can have is named before and stays out, and the patient's picture is of this practice's category for pictures of patients. The group that is chosen there may open the new one. A paper is refused there, and a dashboard at Sheets.
- The words that make a user name and a password for the patient are refused, as looking at the dashboard would make them.

## Two people at one layout

- Each save goes with the version that was read (`If-Match`). Refused (412), the page reads the layout again and **puts both together field by field**: what only the other one changed is taken, what only I changed stays. Where both changed the same
  field, both are shown side by side and one is chosen. Nothing is written over unseen.
- While a layout is open, `sheetdef.updated` says "Somebody has changed this layout" at once, and not only with Save.
- An answer that was lost: the same save goes again with the same key before anything else, whatever was typed since; that goes after it. Nothing is made twice by it.
- What isn't saved is asked about when one leaves.

## Sheets that were filled already

They keep their own fields, with the words as they were signed. Changing or deleting a layout changes none of them.

**Also one that is begun or still waits for the patient.** A sheet has its fields from the moment it is made, also in the queue of a shared device, and a save changes only those. So a field that is deleted from the layout takes no answer with it. The patients' own app begins eForms alone, and no sheets.

**The revision** goes up when a field comes or goes, or a fixed text changes; moving doesn't count. Where patients fill forms themselves, it decides, by the setting of that form, whether they fill a new one or look through the last. So the page says it before it saves such a change.

**The day it was made** decides that an old layout prints its words 5 higher. A copy of an old one stays an old one (`IsCopyWithoutDate`), so that it prints as before.

## What is never lost

- **A kind of field that the page doesn't know** shows as a frame with its name and "Kept as it is". It can be moved only on purpose, and is saved as it was.
- **A member that the page doesn't know** stays, as only what was changed is sent.
- **Before each save** the page counts: every field that was read must be there, changed, or deleted by somebody. Otherwise it isn't sent, and the page says so. That is a test of its own.
- **A font, a picture, a category, an auto note, an allergy that isn't there any more** is named at the field, and the field keeps it.
- **Fields of a later part, another language or another arrangement** are counted in the list: "212 fields, 4 of them can't be changed here yet".
- **A file that is imported** and has a kind or a value that isn't known is refused with the reason. Something more that can't be taken over is named before it is imported. Nothing is left away silently.

## Operations

| Operation | For | Permission |
|---|---|---|
| `getReferenceData`: `SheetDefs`, `SheetFieldDefs`, `Prefs`, `ClinicPrefs`, `Clinics`, `Referrals`, `Automations` | The list, its texts that don't fit, and what uses a layout | Anybody |
| `listLaboratories`, `listPayPlanTemplates` | What uses a layout | Anybody; `AccountModule` |
| `getSheetDefWhole` | A layout with its fields and its version | Anybody |
| `saveSheetDef` | Rename, copy, a new one, the editor | `Setup` |
| `deleteSheetDef` | Delete | `Setup` |
| `savePreferences`, `setClinicPrefs` | Defaults, of the practice and of a clinic | `Setup` |

## Decided

Yes to all six, 2027-01-01:

1. **One measure** as [described](#the-same-on-the-screen-and-on-paper): one in the page, one on the server, the same cases for both, and the web server's fonts on the screen once it gives them.
2. **Delete without a question** in the editor, as it can be undone. Deleting a whole layout asks.
3. **Arrows with Shift by 10.** The Windows program moves by 7.
4. **Two fields on each other after aligning** are refused, as now.
5. **Layouts of the Chart module** stay with the Windows program. Those of a dashboard did too at first; since 2027-01-01 the editor opens them, as the web app shows dashboards itself.
6. **The order of the parts:** letters and labels before forms.

## Related

[form-fill.md](form-fill.md) · [patient-forms.md](patient-forms.md) · [web-server.md, Papers](../web-server.md#papers)
