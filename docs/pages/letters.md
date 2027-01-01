# Letters and labels

Id `letters`, a panel, phase 2, size M. It belongs to the patient's family pages. Parts and words as in [ui.md](../ui.md).

Read from the Windows app at 6db79b093, and compared with version 1.0.4: `FormOpenDental` (Letter, Label and their menus), `LabelSingle`, `FormLetterMerges`, `ChartLetterL`, `DocxMailMerge`,
`FrmChartLetterProperties`, `FormQuery.MakeReadable`, and for letters to many `FormRpTreatmentFinder`.

**Status.** Built, in `web/src/modules/letters`, and the letters to many in `web/src/app/letters`. What is missing stands at the end.

`openPanel("letters", { PatNum })` opens it for a patient, with `tab: "letter"`, `"merge"`, `"chart"` or `"labels"` at that part;
`openPanel("letters", { DocNum })` opens the properties of one chart letter.

| File | What |
|---|---|
| `LetterPart.tsx` | A letter to the patient or to a referral |
| `MergePart.tsx`, `values.ts`, `docx/` | Letter Merge; how the facts of the API are written; the Word file |
| `EditLetter.tsx`, `letterFields.ts`, `docx/begun.ts` | The setup of one letter: its template, the fields that it can have, a template to begin with |
| `ChartPart.tsx`, `Properties.tsx` | The chart letters, and one of them |
| `LabelsPart.tsx`, `labels.ts`, `fit.ts` | The labels, which there are, and how a long name fits |
| `app/letters/` | The layouts for letters; letters to many |

## Letter

| Part | Rule | Read in |
|---|---|---|
| To whom | The patient, or one of the referrals | `menuLetter_Popup` |
| Which letter | The practice's layouts of the type Patient Letter or Referral Letter; without any, the one that comes with the program | `toolButLetter_Click` |
| Procedures, appointment | Asked when the layout has a table of procedures, or names an appointment in its text | `SheetUtilL` |
| Then | It opens filled on the page [Fill a form](form-fill.md), which prints, signs and keeps it | `FormSheetFillEdit` |

## Letter Merge

| Part | Rule | Read in |
|---|---|---|
| Categories, Letters | From the setup of Letter Merge. **Add** and **Edit this letter** open a letter's own setup; Edit Categories is in the definitions | `FormLetterMerges` |
| The template | A `.docx` or `.dotx` of the practice's folder for letter templates, where the server serves it | `ChartLetterL` |
| Values | Dates as 1/2/2027, amounts with cents, definitions and providers by name, the age of a child with its months | `MakeReadable` |
| Before anything goes out | Which fields have no value, which ones the letter doesn't have, which ask for a form of their own | `DocxMailMerge` |
| Word File | The file is downloaded. With an Image Folder it is stored there first. A commlog says "Letter sent: " and the letter's name | `butPreview_Click` |
| Chart Letter | Kept in the chart, with `ProcComplCreate`; then its properties open | `CreateFromTemplate` |

**The Word file is data.** Nothing in a template runs, and no link in it is followed:

- Refused, with words: `.doc`, `.docm`; macros, other files inside, links to outside; a field that isn't a merge field, such as IF or INCLUDETEXT; a field that
  isn't whole; a file that isn't a Word file, has entities in its XML, more than 1,000 parts or more than 60 million bytes.
- Left as they are: fields that Word counts out by itself, such as the number of the page.
- Taken off, and the page says so: the link to the data of the template's last merge, and the one to the template on which it was made.
- A field is found in the text, in tables, headers, footers and notes, also where Word has spread it over several runs. Its value looks as the field did.
- The same letter is the same file, byte for byte. So one that is sent again after a lost answer is known.
- The name of the file that is downloaded is the letter's. It has no patient's name.

## Edit Letter Merge

| Part | Rule | Read in |
|---|---|---|
| Needed | A description, a category, the template's name, and one field of the patient or the referral | `FormLetterMergeEdit.butSave_Click` |
| Template | Chosen from the folder, put there from this computer, or a **New template** that lists the chosen fields. A name that is in use is refused | `butBrowse_Click`, `CreateDocxTemplate` |
| To change it | **Word File** goes out, **Put in a changed file** puts it back over the one that it began with. If somebody else has changed it meanwhile it is refused; a file that wasn't taken from here asks first | `butEditTemplate_Click` |
| Datafile Name | Only the Windows app needs it. Left empty it gets the template's name | `butSave_Click` |
| Fields | By the names that they have in the template, in three groups. One that isn't known here stays until it is taken out | `FillPatSelect`, `FillListReferral`, `FillListOther` |
| Delete | Asked. The template stays in its folder | `butDelete_Click` |

## Chart letters

The list has the newest first; old versions and deleted ones by a check box.

| Part | Rule | Read in |
|---|---|---|
| Description, date, provider | With `ProcCompleteNote` for the letter's date; no date in the future | `FrmChartLetterProperties` |
| Signature | By who is signed in, and only when the file is the one that was saved. A new version has none | the same |
| Match, No Match, File missing | The hash of the file and the stored one. No Match is entered in the audit trail | the same |
| Edit Document | The Word file goes out, and the changed one is put in as the next version: a browser can't watch Word | `ChartLetterL` |
| Delete | Asked. It stays visible with Audit | `butDelete_Click` |
| An old version | To look at only | `FrmChartLetterProperties_Loaded` |

## Labels

First the one of the button Label, then the entries of its menu: the practice's own layouts or the three that come with the program, the patient's carriers, the
referrals. A label is always new and is kept nowhere. The audit trail has it that it was printed; without that entry nothing is printed.

**Nothing is cut off.** A name that is too long for its place is written smaller, down to 7 points; then it takes another line and moves down what is below it.

## Birth dates and Social Security numbers

A paper and a merged letter have them in full, as in the Windows app. The previews are screens: there each of their digits is an x, for everybody, and the page says
so.

## Letters to many

`useLettersForMany()` in `web/src/app/letters` gives a function for any list: `writeLetters({ people, kind: "PatientLetter", onDone })`.

- One layout for all. For whom something is missing, and who can't get a letter and why, stands there before Print.
- One printing. Then the old question "Would you like to save the sheets for the selected patients?"
- What is kept is what was printed: nothing is filled a second time.
- Each patient's letter is a save of its own with its own key. One that fails holds up no other one, and **Save these again** sends only those.
- A layout that asks for procedures or an appointment goes without them, as before.

**Operations:** `fillSheet`, `fillSheets`, `createSheets`, `getRecordsForSheet`, `getPatientReferrals`, `getPatientInsuranceSummary`, `logPrinting`, `getLetterMergeData`,
`getPracticeFile`, `uploadDocumentFile`, `createDocument`, `createCommlogs`, `listChartLetters`, `getChartLetter`, `createChartLetter`, `updateChartLetter`,
`deleteChartLetter`, `saveChartLetterVersion`, `logChartLetterMismatch`, `getDocumentFile`, `getLetterMergeWhole`, `saveLetterMerge`, `deleteLetterMerge`, `listPracticeFiles`,
`uploadPracticeFile`.

## Differs from the windows, on purpose

| What | Why |
|---|---|
| Letter Merge prints from Word, not by itself | A browser can't drive Word |
| No data file, no View Data | They were for Word's own merge |
| A template that can't be filled whole is refused | No code of a field is ever left in a letter |
| The signature is drawn on the page | By a button or a signature pad it is signed in the Windows app |

## What is missing

| What | Why |
|---|---|
| Save PDF Copy, and printing a merged letter at once | Nothing makes a PDF from a Word file yet |
| Quick letters | They belong to Setup > Forms and Notes > Letters. Their texts go nowhere: the Windows app shows them, and no longer prints them |
| `.doc` templates | Save them as `.docx` once |

[form-fill.md](form-fill.md) · [chart.md](chart.md) · [communication.md](communication.md) · [parity.md](../parity.md) · [ui.md](../ui.md)
