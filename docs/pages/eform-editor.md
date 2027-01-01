# eForms: the list, and the editor (`forms-setup`, `eform-editor`)

**Addresses** `/setup/forms` (the list, beside the sheets) and `/setup/forms/eforms/{EFormDefNum}` (the editor) · **size** S and L · [parity.md](../parity.md#setup)

The windows are `FrmEFormDefs` with `FrmEFormPicker` and `FrmEFormSetup`, `FrmEFormDefEdit` with `FrmEFormDef`, a window for each kind of field (`FrmEForm…Edit`), `FrmEFormFieldPicker`, `FrmEFormFieldChildren`,
`FrmFont` and `FrmParagraph`. A *layout* is what the program calls an eForm def. An *eForm* is one that somebody fills ([eform-fill.md](eform-fill.md)).

**Status.** 2027-01-01. Built are all parts, walked on the API's trial server: [the list](#the-list), but for what waits there, [files](#files), and of [the editor](#the-editor) the look, the order, [the questions](#the-fields), [labels](#labels), lists and insurance, [conditions](#conditions) and
[texts in other languages](#languages). Choosing a [link](#links) waits for a later version of the server, and the page says so there ([E2](#what-the-api-lacks)).

## How an eForm differs from a sheet

| | A sheet | An eForm |
|---|---|---|
| Where a field stands | At a place on a paper, in hundredths of an inch | After the one before it, or beside it. Nothing has a place of its own |
| What one arranges | Places and sizes | An order, rows and pages |
| What shows | Everything | What hangs on an answer, on an age, or on the patient being a minor |
| Languages | Each language has fields of its own | Each field has its texts in other languages |
| On a phone | A list beside the paper, made by hand | The same form: each question has the whole width |

So there is no paper here, no helping lines and no page ends, and no second program that has to measure the same. What the two editors have in common is undo, choosing, copying, saving and two people at one layout.

## The parts, in order

Each is of use by itself.

| | Part | What one can do with it |
|---|---|---|
| 1 | **The list** | See every eForm; add an empty one, rename, copy, delete; what uses it; the two spacings and the two settings of the import |
| 2 | **Look** | Open a layout and see it as a patient does, on a wide screen, a tablet and a phone, and try its conditions. Nothing can be changed yet |
| 3 | **Order** | Move, copy, cut, paste and delete fields, rows and pages; the layout's own properties; undo; saving |
| 4 | **Questions** | Add and change text, date, check box, choices, signature, page break |
| 5 | **Conditions** | What shows when, for one field, several or a page, with what hangs on what |
| 6 | **Labels** | Rich text, with the words that are filled in |
| 7 | **Lists and insurance** | Medication list, patient list, insurance with the questions that belong to it |
| 8 | **Languages and files** | Texts in other languages; import and export |

A layout with something of a later part opens from part 2 on all the same. What can't be changed yet shows at its place and is saved as it is.

## The list

Built, in `web/src/modules/setup/eforms`. One section of `/setup/forms`, beside the sheets: `?view=eforms`.

| Old | New |
|---|---|
| The list, in the order of the names | The same, with a search, and when a form is due where the server says it |
| Add: blank, or one that comes with the program | **Add**: a blank one. Those that come with the program wait for the server: [E1](#what-the-api-lacks) |
| Duplicate | **Copy**, with " Copy" behind its name as there, and its texts in every language |
| Double click | The panel of the eForm, with its name to change, its pages, fields, languages and spaces, and when it is due, and **Edit** |
| Delete, in the editor | In the panel, and later in the editor too. It asks first. One that a rule for due forms names can't be deleted, and the panel has the rules |
| Import, Export | **Import** above the list, **Export** in the menu of a row: [files](#files) |
| eForm Setup | **eForm Setup**, below the list: space below and to the right, and whether a typed allergy or problem that the list doesn't have is imported as Other |
| Settings, Patient App, Due Rules | Parts of `forms-setup` of their own |

The first time the list is opened in a practice without any eForm, the program puts its own into it. The page doesn't: looking at a list changes nothing. It offers them under **Add** once the server gives them.

## The editor

Left the form, as the page for filling draws it; at the right what is chosen, what can hardly be meant so, and the properties. On a narrow window the right part stands below. It needs `Setup`; without it a layout can be looked at.

**One drawing.** The form here and the form that a patient fills come from the same code: `web/src/modules/forms/eform` has the rules (`rules.ts`), the rich text (`rich.ts`) and the fields (`FormFields.tsx`). So the editor stands in
`web/src/modules/forms/eform/editor`, and not in the setup's module, as modules take nothing from each other. What it shows is what the patient gets.

**How wide.** Three buttons: as on a wide screen (the layout's width), a tablet, a phone. The program tells one to pull its window for that.

**Try it.** A switch: then the form can be filled as by a patient, and questions come and go by the answers. What is typed there belongs to nobody, is kept nowhere and is gone with the switch. A condition that is changed meanwhile counts there at once, and the answers stay. Without it every field shows, also those
that hang on an answer, each with a word about when it does.

### The layout's own properties

| Property | Rule |
|---|---|
| Description | Needed, 255 letters. Patients read it |
| Type | Patient Form, Medical History or Consent. It changes nothing so far, and the page says so |
| Labels Bold | For text, dates, choices and signatures |
| Max Width | 50 to 1,000, in units of which an inch has 96; 450 at first. What isn't a number is refused here; the program takes 450 without a word |
| Space Below, Space to Right | 0 to 100. Empty is the practice's own |
| Save to Image Category | None at first. The program advises against it, as eForms show in the Chart already; the page says the same |

### The fields

| Kind | What one sets beside width, space, border and condition | Part |
|---|---|---|
| Text box | Label; [link](#links); required; wraps; locked for the patient; name for reports, and beside it [Used as](#who-signs); from the guarantor where the patient has none (address, wireless phone); imports by itself | 4 |
| Date | Label, link (Birthdate), required, name for reports, imports by itself | 4 |
| Check box | Label at its right; link; locked; name for reports. Required only for "no allergies" and "no problems": then one has to check it or name one | 4 |
| Choices (radio buttons) | Label above, left or right; the choices, at least two: what the patient reads and what is stored; link; required; imports by itself | 4 |
| Signature | Label, required, [signed by](#who-signs) | 4 |
| Page break | Nothing | 4 |
| Label | Rich text, with words that are filled in | 6 |
| Medication list | Title and heads; whether it has strengths; filled beforehand or empty; what is imported; required | 7 |
| Patient list | Label, required | 7 |
| Insurance | Label; first, second or neither; the words for None, New and Existing; imports by itself | 7 |
| **Anything else** | Nothing. It stands there as "Kept as it is", with its kind | |

- **What imports by itself is required**, as there, but for a check box and insurance: the page sets both together and says so. What that means for the chart is in [eform-fill.md](eform-fill.md#what-goes-by-itself).
- **Choices** are a table with two columns. Two that are stored alike are allowed (Other and Nonbinary), and so is one that stores nothing: it changes nothing in the chart. The page says at the row what it does.
- **Insurance** takes the first place, primary or secondary, about which nothing asks yet. Two can't ask about the same. Another word for New takes along what shows by it. When it is added it asks whether the questions about a new one
  come with it: subscriber, relationship, carrier, phone, group, employer, ID. Which ones these are the server says ([E2](#what-the-api-lacks)); before it does, nothing is asked. All of it is one step to undo.
- **A medication list** keeps its settings in its label, as the program does. What the page doesn't know in there stays. The strengths go into the note of a medication in one of four ways, or not at all.
- **The size of letters** of a single field (50 to 300 percent) can be set, as the Windows app and the paper follow it. The page for filling doesn't ([why](eform-fill.md#differs-from-the-window-on-purpose)), and the editor says so at the number.

**A label that changes** takes along what hangs on it by that label, and another word for a choice goes into the conditions that name it: one step, without a question, and Undo takes all of it back. While one types, the label can be empty or that of another field; what belongs to it is
known from the beginning of the typing. Of two fields with the same label nobody can say on which a third one hangs: then nothing goes along, and the page marks it. Texts in other languages stay, and the page says so; of a choice that nobody has translated yet the usual word follows.

### Links

A link says where an answer belongs: a field of the patient, an allergy or a problem by its name, insurance, a vital sign, a patient field of the practice.

- **Offered** is what fits the kind of field. Which ones these are, their usual choices, and which may import by themselves or come from the guarantor, stands in the program only: [E2](#what-the-api-lacks).
- **A name that isn't in the practice's list** (an allergy, a problem, a patient field that was deleted or hidden) is marked at the field, and the field keeps it. The program names only the patient fields.
- **The same link twice** is marked too. It can be wanted, as for a form for adults and children. Which one counts is said: the one that shows.
- Changing a link brings its usual choices, after a question, when the choices were changed by hand.

### Who signs

A signature box has strokes and no name. Where a parent signs for a child, a text box can say who it was: **Used as** is None, Signer's name or Signer's relationship, for text boxes only.

- It is no member of its own. It writes `SignerName` or `SignerRelationship` into the name for reports, so both always show the same: whoever types one of the two there has chosen it, whatever its capitals and the spaces around it, and any other name means None.
  None takes only these two away, and leaves another name as it is.
- At the text box stands "This answer is who signs", and at the signature box the text box that says who signs, with a way to it.
- **Signed by**, at a signature box: the patient, or the practice's dentist, witness or staff. It writes the end of the name for reports (`…_dentist_signature`, `…_witness_signature`, `…_staff_signature`), by which the patients' own app knows the box of the practice.
  With two or more boxes and none of the practice's the page says that the patient will be asked to sign all of them. The Windows app keeps that name and has no field for it.
- **Marked as wrong:** two fields that are the same of the two, and one that is hidden by a condition while the signature shows.

It counts where patients fill forms in their own app: the server takes the answer as the name or the relationship of the signature. `saveEForm` knows no signer, and neither does the window in which the staff fills one: there it is an answer like any other, and so it is
on [the page for filling](eform-fill.md).

### Arranging

Everything that the mouse can do has a key. A screen reader hears the field's label, kind, page and row, and after each move the new place.

| | Mouse or finger | Keyboard |
|---|---|---|
| Go to a field | Click | Tab goes into the form, and the arrows from field to field; Home and End |
| Choose several | Ctrl and click; Shift and click, from the last one to this | Ctrl+Space adds or takes away; Shift with the arrows; Ctrl+A all of the page |
| Move | Drag: a line shows where it goes, above, below or beside another. Or the buttons **Up**, **Down**, **Beside**, **Apart** | Alt with up and down, by a row; Alt with left and right, beside the one above or away from it |
| To another page | Drag; **Page before**, **Next page** | Alt with Page Up and Page Down |
| Width (part 4) | Drag the field's right edge | The number at the right |
| Add | A button; it comes behind what is chosen, else at the end of the page | The same |
| Copy, cut, paste | The buttons | Ctrl+C, Ctrl+X, Ctrl+V. Also from one layout to another, with the texts in other languages |
| Undo, redo | The buttons | Ctrl+Z, Ctrl+Y |
| Delete | The button | Delete. No question, as it can be undone |
| Open what one sets | Click: it stands at the right | The same |
| Out of it all | | Escape |

- **Beside each other** go text, dates, check boxes, choices and labels. The others have a row of their own, and the page says so instead of refusing in silence.
- **A row has one kind of width**, percent or units. Changing one changes all of its row, as there, in one step. Percent that come to more than 100 are divided, and the page shows what becomes of them.
- **On a phone** each has the whole width, whatever is set here.
- **Undo:** each thing that one does is one step, also a drag, a paste of twenty fields, or an insurance with its questions. At least 100 steps, until one leaves. It covers the layout's own properties too.

### Conditions

What hangs on what is the hardest to see in the old window. It names a parent by its **label**, in English and up to 255 letters, and nothing else ties the two together.

| | |
|---|---|
| The parent | A check box, choices, a date (an age) or insurance with a label of its own; or **Patient is a minor**, which is no field |
| The value | Checked or not; one or several of the choices, by what the patient reads; "under" or "over" and a number of years; None, New, Existing. For a minor nothing |
| One, several, a page | The same box for what is chosen, and **Choose page** chooses all of one. Different ones stay until somebody sets one for all |
| What can be a parent | Not the field itself, nor one that hangs on it, as that would go in a circle. Two with the same label can't be told apart: they aren't offered, and are named |
| What shows it | At each field "shows when *Do you smoke?* is checked", and at the parent how many hang on it, with a way to each. Chosen, both are marked in the form |
| A label is changed | What hangs on it goes along, and the page says how many. The program asks, but for insurance, and with No they always show. Here undo takes it back |
| A parent is deleted | What hangs on it would always show. The page names it and offers to delete it too, or to take the condition away. Of one that is cut nothing is asked: what hangs on it is marked until it stands somewhere again |

**Marked as wrong**, also in a layout that came so:

- a parent that the form doesn't have, as then the field always shows, and two fields with the label that something hangs on;
- a value that the parent can't have, as after its choice was renamed: then the field never shows. The program says nothing of it;
- a circle, where two hang on each other, and a condition on itself;
- a question that is required and hangs on one that can't be reached.

`{PatientIsMinor}` can't be a label.

### Labels

Rich text as the program has it, beside the form, with its looks above and below it: bold, italic, underlined, size, color, background; paragraphs left, in the middle, right, justified, with an indent, a margin and Hanging Indent; lists with dots or numbers.
**Words that are filled in** stand in square brackets (`[nameFL]`). They are typed; the list to choose from comes with a later version of the server ([E2](#what-the-api-lacks)).

- **Stored is the program's own form of text** (`FlowDocument`). `richText.ts` reads it tag by tag, and writes what the program's editor writes. What is written was read by the program's own reader of such texts, and came back the same. Nothing of it ever becomes markup of the page.
- **Fonts and languages of a text** aren't offered, and go along untouched.
- **Something in it that the page can't show** (a table, a picture, other lists, a line through a word) is named, and such a label can't be changed here: it would lose that. It is saved as it was, letter by letter.
- **One word in brackets with two formats** isn't filled in. The program warns, and one can save all the same. Here the page sets one format for the whole word, that of its first sign, and says so.
- **Pasted text** keeps bold, italic, underlined, lists and paragraphs, and loses everything else. It is read as data too, and no element is made of it: the web server forbids that.
- **The browser takes the keys**, the spelling help and the keyboards that put a letter together from several. After each change the page looks for what is different, changes its own text alike and draws it again.
- **Filling a form** shows the same colors, indents and margins.

### Languages

The languages are those of the preference for patients. The chosen one shows in the form, and the chosen field has each of its texts with the usual one below it. One that the practice no longer has stays there as long as the form has texts in it.

- Translated are labels, choices and the words of a medication list, a patient list and insurance. Conditions stay in English.
- **What lacks a text** is counted at the language, "4 of 31 are missing", with the way to the next one. The patient reads the usual one there, as now. Counted too is what has the usual words in both.
- **Of a field with several texts** each is needed, as the patient would read nothing for an empty one: when one leaves it empty, it takes the usual words.
- **Labels** count, and have a rich text of their own in each language. It begins with the usual words.
- A choice that is added, moved or deleted goes along in every language. The server takes choices off the end only, so the page sends the texts of a language in the new order itself.
- No text may have a `|`, as the program divides by it.

## What is checked before it is saved

With a list of everything that is wrong, not one after the other, and a click goes to the field. Nothing is taken away by itself.

| Kind | Rule |
|---|---|
| The layout | A description. No two page breaks one after the other, none at the beginning or the end |
| Labels | No `\|` in the label of choices or insurance, nor in a choice. Not the name of the condition for minors |
| Choices | Two at least |
| An allergy or a problem | A name |
| Insurance | The first and the second only once. A word for each of the three |
| A condition on choices | A value |
| Width, space | Width 0 (all of it) or a number; space 0 to 200, or empty |
| What is marked as wrong about conditions | One can save all the same, after reading it, as the program lets one |

**A layout that was wrong before** can still be saved when the fault isn't of this save: what the server takes, the page doesn't refuse.

## Two people at one layout

As with [sheets](sheet-editor.md#two-people-at-one-layout): each save goes with the version that was read (`If-Match`); refused (412), the page reads the layout again and puts both together field by field. Where both changed the same field, both are
shown side by side and one is chosen. Here the **order** is a thing of its own: where both moved fields, the other one's order stands there, and mine is offered.

`eformdef.updated` says "Somebody has changed this layout" at once. A lost answer: the very same save goes again with the same key, before anything else. What isn't saved is asked about when one leaves.

## Files

- **The format is that of the Windows app,** in both directions: the XML of its Export. The texts in other languages go along as one more member of a field; the Windows app passes over it.
- **Several at once,** in the order of their names, each with a save of its own. At the end stands how many were imported and, for each one that was left out, the reason. A description that is taken gets " (2)" from the server.
- **Left out is** what is no exported eForm, has no description, has a member or a kind of field that the page doesn't know (named with the number of the field), a value that is no number where one belongs, a document type, more than 5 MB or more than 5,000 fields, and what the server refuses. At most 50 files go at once.
- **Read as data only:** nothing in a file is run, shown as markup or asked for elsewhere.
- **Not taken along** are the numbers of the record and its fields, the day it was made, and the image category: its number means another one in another practice, and the page says so.

## Forms that were filled already

| | What it has | When the layout changes |
|---|---|---|
| Filled or signed | A copy of every field, with its words, choices and conditions, from the day it was made | Nothing in it changes. A question that is gone from the layout is still in it with its answer |
| Stored unfinished, by the staff here or in the Windows app | The same copy | The patient goes on with the questions of the day it was made |
| **Begun by a patient in their own app** | Only the answers, by the numbers of the fields. The server lays it out by the layout as it is now, at each read, save and signing | The patient sees the new texts and questions at the next read. **A question that is deleted goes with its answer** |

- **The page says so** as long as a change of the fields isn't saved, and where a question is deleted on which others hang: "Forms that are filled stay as they are. Forms that patients have begun in their own app change with the layout: a question that you delete goes with its answer."
- **Before a save that deletes questions** it names them and asks. How many forms are begun no server says so far: [E3](#what-the-api-lacks).
- **What moves keeps its number,** and so do cut and paste in the same layout, as long as the question wasn't saved away meanwhile. Pasted a second time, or into another layout, it is a new one.

## What is never lost

- **A kind of field, a link, a member that the page doesn't know** stays and is named. A field that wasn't changed is sent with its number and nothing else, and so the server keeps every member of it. Proved on a real server with each of the ten kinds: moved, saved and read again, only what was changed was different.
- **Before each save** the page counts: every field that was read must be there, changed, or deleted by somebody. Otherwise it isn't sent, and the page says so. That is a test of its own.
- **Texts in a language that the practice no longer has** stay with their fields, and are counted.
- **A file that is imported** and has something that the page doesn't know is refused with the reason: [files](#files).

## Operations

| Operation | For | Permission |
|---|---|---|
| `getReferenceData`: `EFormDefs`, `Prefs`, `Defs`, `PatFieldDefs`, `PatFieldPickItems`, `DiseaseDefs`; `listAllergyDefs` | The list; the names that a link can have | Anybody |
| `getEFormDefWhole` | A layout with its fields, their texts in other languages, and its version | Anybody |
| `saveEFormDef` | Rename, copy, a new one, the editor. The whole list of fields in its order; one without a number is new, one that is left out is deleted | `Setup` |
| `createEFormDefs` | Import of files | `Setup` |
| `deleteEFormDef` | Delete | `Setup` |
| `savePreferences` | The two spacings and the two settings of the import | The server says it for each setting |
| `listFormsRules` | When a form is due, and what prevents deleting it | Anybody |

A new layout isn't stored before its first save, and neither is a new field. So whoever closes the page leaves nothing behind.

### What the API lacks

| | Needed for | Proposed |
|---|---|---|
| E1 | The eForms that come with the program. `fillEForm` with `BuiltIn` answers one that is filled for a patient. They are files of the program, and a browser has none of them | One read with each of them as `getEFormDefWhole` has one, without numbers |
| E2 | What one can choose from: the links of each kind of field with their usual choices, which of them may import by themselves or come from the guarantor, and the words in brackets for a label (`EFormFieldsAvailable`, `EnumStaticTextField`) | In the same answer, as is proposed [for sheets](sheet-editor.md#what-the-api-lacks) |
| E3 | How many patients have begun this form in their own app, to say it before a question is deleted. `listForms` has those of one patient | One more member of `getEFormDefWhole` |

One read for E1 and E2 comes with a later version of the server. Parts 1 to 3 need neither. Part 4 would need E2, and part 6 its words. A list of the page's own would be old with the next version.

## Differs from the window, on purpose

| What | Why |
|---|---|
| No window for each field: what one sets stands beside the form | One sees at once what it does |
| Undo, and no question before a field is deleted | As with the sheets |
| Conditions are shown at both ends, and wrong ones are marked | A question that never shows is asked of nobody, and nobody notices |
| What hangs on a label goes along when the label changes | The other answer makes questions show to everybody |
| Opening the list doesn't add the program's own forms | Looking changes nothing |

## Decided

Yes to all five, 2027-01-01:

1. **The editor stands in the module of forms**, as [described](#the-editor), so that it draws with the same code as filling. The list stays in the setup.
2. **The order of the parts.** Parts 1 to 3 need nothing of the server. E1 and E2 are to be there for part 4.
3. **A label is renamed:** what hangs on it goes along without a question, and can be undone. The program asks.
4. **Labels that the page can't show whole** are only to be looked at, and not changed.
5. **The program's own forms** come by Add, and not by themselves into an empty list.

## Related

[eform-fill.md](eform-fill.md) · [sheet-editor.md](sheet-editor.md) · [patient-forms.md](patient-forms.md)
