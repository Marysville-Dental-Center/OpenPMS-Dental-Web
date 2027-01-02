# Fill an eForm (`form-fill`)

**Address** `/forms/{EFormNum}?Is=eForm&PatNum=`, and `/forms/0?Is=eForm&PatNum=&EFormDefNum=` for a new one · **size** L · the window Fill Out eForm
(`FrmEFormFillEdit` with `CtrlEFormFill`) and what it opens: `FrmEFormPatientPick`, `FrmEFormPatientAdd`, `FrmEFormInsPickExisting`. Sheets are in
[form-fill.md](form-fill.md).

**Status.** 2027-01-01. Written, in `web/src/modules/forms/eform`, against made-up answers, and walked on the API's trial server: filling, signing, saving and the import window. Not yet tried there: a patient's hands, a form that waits unfinished, what goes by itself, and paper. What waits stands under
[Left out](#left-out).

| File | What |
|---|---|
| `rules.ts` | What shows by an answer, pages, what is missing |
| `rich.ts` | A label's rich text, read as data |
| `draft.ts`, `saves.ts` | What is typed and signed, what of that is sent, and what becomes of a save |
| `family.ts` | The people and the insurance of the family |
| `EFormFill.tsx`, `FormFields.tsx` | The page, and its questions |
| `HandedEForm.tsx` | What a patient holds |

## The questions

| Kind | What one does |
|---|---|
| Text, date, box, choices | Type, tick, choose. On a tablet phone numbers, e-mail addresses and numbers bring their own keyboard. An answer to choices that aren't required can be taken back |
| Label | Rich text. It is read tag by tag into the page's own elements and never as markup. One that can't be read shows its words |
| Medication list | Lines with Add and Delete; **None** where there is no line |
| Patient list | Somebody of the family; **Add family member** with `PatientEdit` |
| Insurance | None, New or Existing. Existing shows what the family has, as `FrmEFormInsPickExisting` does |
| Signature | Drawn in its box. An eForm has no signature by a button, and nobody signs for somebody else |
| A kind that the page doesn't know | It is named, stays as it is, and is never sent back changed |

- **Pages** as the form has them, with Previous page and Next page. One on which nothing shows isn't there.
- **Side by side** only where there is room; on a phone one question stands below the other. What an answer hides leaves its place empty: nothing goes up to another row, and what stood beside it keeps its width. On a phone each has the full width.
- **What an answer hides** (`SetIsHiddenConditFlags`) goes from the page with all that hangs on it, and isn't required. The rules are in
  `crates/paper/tests/eform-cases.json`, which the web server's papers are to follow as well.
- **Two ways to count an age.** A question for minors (`{PatientIsMinor}`) goes by the form's own day (`DateTimeShown`), signed or not: the API says it (`IsMinor`), and the page never works it
  out. An age that hangs on a date field ("<18") goes by today while the form isn't signed, and by the form's own day once it is, for as long as a signature stays.
- **Hidden answers stay in the form**, as in the Windows app, and none goes into the chart by itself. The staff reads which ones they are, before Save and whenever such a form is opened,
  and can clear them. What only a minor's guardian is asked is emptied by the API.
- **What is missing** is named with Save, all of it at once, each with a way to it.

## Saving

One save for the whole form, with only what has changed. A new one is sent whole.

- **A signed form is locked**, as the signature stands for every answer. After **Unlock** all signatures go with the first answer that is changed, and the page says so before.
- **What was signed just now** goes when an answer is changed after it. So what somebody signed is exactly what is saved.
- **Nobody signs what they can't see.** The page shows only the words of a text. One that has a picture or a table too is said at each signature, "A picture of this form is not shown.", and the form can't be
  handed to a patient.
- **A stored signature** shows as it was drawn, where the server gives its strokes (`SignatureStrokes` of `/eforms`); else the box says when it was signed. Who signed, an eForm doesn't keep.
- **Only the family and its insurance** can be chosen. The API refuses anybody else (`not_of_family`), and looks only at a choice that was changed.
- **Changed by somebody else meanwhile:** the page asks before it overwrites that.
- **No answer came:** nothing can be changed, and **Retry** sends the very same with the same `Idempotency-Key`. The rest is as with [the sheets](form-fill.md#saving).

## In a patient's hands

It needs a web server that holds the browser to this one form, and an API that keeps unfinished forms (`UnfinishedForms` at `/eforms`); else the button says what is missing.

- The patient sees the questions, page by page, and **Done** at the end; nothing of the practice: no description, category, day or other patient.
- **Nothing is read there.** The staff's page has read the form, the family and the insurance before, and gives on only what the program's own windows show a patient: first and last
  names, and of an insurance the carrier, the subscriber and the subscriber's ID.
- What the practice has locked can be read and not changed. What is signed already can't be changed; an empty box can still be signed.
- **Done** sends `EFormNum`, of the form only `DateTimeSubmitted`, of each changed field its number with `ValueString` or `Signature`, and `IsMedicationNone`. Nothing else, as the web server
  refuses a save with any other member.
- **Given back without Done:** what the patient typed is still on the page when the same person signs in again, and the page says that it isn't saved.
- **The page is loaded anew:** the browser asks first. Then the session ends, what was typed is lost, and the page says "Please give this back to our staff".
- A new form is stored before the patient gets it, without asking for what is required (`RequiredSkipped`).

**A form of nobody** asks first whose it is. Until a patient is chosen only the name on it shows, to find them by. Then it goes to that patient's forms, with its version, and opens as any other. One that is still being filled stays so.

**Being filled.** Until the patient gives such a form in, it is unfinished (`IsUnfinished`, where the server lists `UnfinishedForms` at `/eforms`). The page and the list say so, and nobody imports or prints it meanwhile. The first save that asks for everything finishes it, and sets the status Filled: **Done** of the patient, or
**Save** of the staff, also when nothing else has changed. Whoever made the form may finish it for some hours without `EFormEdit`, as with the sheets, but not take signatures away. The API knows
whose it is and for how long, so the page lets one try.

**Without a signature.** As with [sheets](form-fill.md#in-a-patients-hands): Done without one asks "You haven't signed yet", beginning at **Sign**, where there is a box for a signature. Whose box it
is goes by its label here too. Given back unsigned all the same, the staff reads that, and the form keeps the mark **Not signed by the patient**, with the boxes that are signed and empty by their labels. A consent (`FormType`) that leaves a text or a date open is asked about before it is handed over,
and when it is saved with a new signature.

## Operations

| Operation | For | Permission |
|---|---|---|
| `getAccountModule`, else `getFamilyModule`, else `getChartModule` | [Opening the patient](communication.md#operations) | The first that the person has |
| `getEFormWhole` | A stored form | Any module's |
| `fillEForm` | A new one | Any module's |
| `getInsPlansToChoose` with `ForForm` | The family and its insurance, only where the form asks for one of them | Any module's |
| `saveEForm` | Save, Done of a patient, Change Pat | A new one: anybody, and whoever made it may finish it for some hours. Else a stored one: `EFormEdit` with its limit by the date |
| `deleteEForm` | **Delete**, after a question | `EFormDelete` with its limit by the date |
| `createPatient` | Add family member | `PatientEdit` |

## The import

Built, against made-up answers. What goes by itself, the API does (`ImportsByItself` of `/eforms`); the page asks for it, says what came of it, and has the window. Read from `EFormImport`, `HealthImportMatch`, `HealthImports`, `EFormImportLater` and `FormSheetImport`.

| File | What |
|---|---|
| `eform/ByItself.tsx`, `eform/waits.ts` | Asks the API for what goes by itself, and says what went in and what waits, each reason in words |
| `import/ImportEForm.tsx` | Reads the form, the chart beside it, the lists, and an insurance that was picked |
| `import/eform-rows.ts` | The lines of an eForm: what each does, and whether it is ticked at the start |
| `import/ImportAnswers.tsx` | The table and the saving, the same for a sheet |

### Two ways into the chart

| | By itself | The import window |
|---|---|---|
| When | Once, when `saveEForm` says that it is due (`IsAutoImportDue`) | Whenever somebody of the staff opens it from Forms |
| What | The questions that the practice has marked `AutoImport`, with a link that allows it, which show and have an answer | Every question with a link |
| Who decides | The practice, in the form's setup | Who sits there, line by line: Field, Current Value, Entered Value, Import Value, Do Import |
| Who does it | The API, from the form as it is stored | The page, with what was ticked |
| Hidden answers | Left out | Offered, named as hidden, and not ticked |
| The form counts as imported | When nothing of it waits | Yes (`IsImported`) |

### What goes by itself

**Decided by the owner on January 1, 2027, for both programs:** an import by itself only fills what is empty in the chart, and adds allergies and problems. Whatever would overwrite a value, or
make an allergy or a problem inactive, waits in the import window until somebody of the staff confirms it.

| Answer | |
|---|---|
| A value where the chart has none | Filled by itself |
| An allergy or a problem that the chart doesn't have | Added by itself |
| Where the patient was referred from, when nobody is named yet; an insurance, as an entry that waits | Added by itself |
| A value where the chart has another one | Waits. Ticked, with both values beside each other |
| A part of an address, or of an emergency contact, where another part of it waits | Waits with it: each of the two is one thing, also when a part of it isn't set to import by itself |
| A "No", or a box that isn't checked, for an active allergy or problem | Waits. Ticked where the form had shown the entry |
| "No allergies", "No problems" while there are active ones | Waits, each entry by its name |
| A name that only looks almost like one that the patient or the practice's list has | Waits, with both names |
| A medication | Always waits |

**The API holds these rules**, once for both programs (with the server after 1.0.0). `importPatientForm` gets the source `EFormAuto`, the form's number and the mark `FromForm`, and no value of an answer: the
API reads the stored form itself. It does so once for a form, and writes the audit trail. Its answer says what was filled, what was added, and what waits, each with its field
(`EFormFieldNum`) and a reason.

**The page**

- asks for it when the list of the patient's forms says that it is due (`IsImportDue`): after Save one is there anyway. A server that doesn't say so is never asked;
- sends the same with the same key when no answer came. Whoever asks a second time gets what waits, and nothing is done twice;
- says what went into the chart and what waits, with the reasons in words, and leads to the import window. A reason that it doesn't know reads "please look at this answer";
- names the fields that wait in one line, as the Windows app does: "to be compared with the chart: Address, City";
- names first what the chart has and the patient's list on the form doesn't: one asks the patient, and nothing of it is changed;
- works nothing of it out itself.

**After a hand-over:** the staff's save before it makes nothing due. The patient's own save does, once. The patient's browser can't import anything. So the staff's page asks for it when somebody has
the browser back, in their name and only if they may; else the form waits in the list.

### Who does what, in the window

| Part | The API does | The page does |
|---|---|---|
| Name, address, phones, e-mail, birth date and others | `importPatientForm`: compares with what is stored, saves, writes the audit trail; leaves out an e-mail address that another chart has | Says which values; reads a date, a choice or a number from the answer |
| Where the patient was referred from | Attaches the source | Finds the one source of that name that isn't hidden; of several none |
| Allergies and problems | `importHealthHistory`, or `Health` of `importPatientForm`: finds the definition by its name, doesn't add what is active already, writes the audit trail | Works out what is to be added and what is to be stopped, and what nobody can tell |
| Medications | The same | Matches the form's list with the patient's by name and strength; the note, by the layout of the list |
| Insurance | `createInsPending`: only ever an entry that waits; refuses one that the patient has already (409) | Works out subscriber, relationship, carrier and numbers from the questions below the choice |
| Vital signs, patient fields | One record for a day, unless the same is there; each field as it is sent | Reads a number with its unit, or an amount |
| The line in the audit trail | One for each save | Nothing |

### What can't be taken twice, in the window

| Answer | Taken a second time | So |
|---|---|---|
| A value, the same as on the chart | No change | Nothing to do |
| The same after somebody has corrected the chart | **Takes the correction back** | The window shows what the chart has now, and looks once more just before it saves, as with the sheets |
| An allergy, a problem, a medication to add | Not added while an active one is there | One that was made inactive since would be added anew. The window shows it |
| One to stop | Stops one that was entered again since | Only in the window, by its number and not by its name |
| **A strength that is appended to a medication's note** | **Stands there twice**, as the page puts the old note and the new text together | The window leaves it out when the note has the text already |
| An insurance that waits | Refused while the same one waits | One that was made a plan or deleted since would be made anew. The window shows what the patient has |
| Vital signs of a day | Not added when the same are there | Nothing to do |

- **A lost answer** is asked for again with the same key and the same body, and nothing else goes before. What was sent is kept as it was: worked out anew it could be another request.
- **Each insurance goes first**, as a save of its own; one that the patient has already counts as added. Then all the rest in one save, which also marks the form as imported. What is refused
  stops what comes after it, so the form stays among those to import.
- **When nobody can say** whether it was saved, the lines begin again with what the chart has then.

### Rules that are easily missed

- "Other" on the form, and not what, is never ticked. Where the chart calls its own "Other" by a name, it has a line of its own all the same, to be looked at.
- Every answer about an allergy, a problem or a medication has a line, with the question and the patient's own word. `saysOf` reads it as the API does: Yes, Y and X, and No and N, in any capitals, and a sign of
  the practice's own whose choice reads so. Any other answer, and one whose sign and choice contradict each other, is set to nothing: a person decides.
- Everything that the server says waits (`HealthWaiting` of `getMedicalHistory`) has a line, whatever its reason is, also one that the page doesn't know. A server that doesn't say it, or a person who may not read it: the
  answers alone count, by the same rule.
- What nobody has decided is named in a question before the form is imported or marked as imported.
- The alert about a form opens the import of that form, and the one about a health history the patient's medical page.
- What makes an allergy, a problem or a medication inactive is asked about once more before it is saved, all of it in one question and each by its name; also in the import of a sheet.
- "None" beside a named allergy or problem: what is named counts, and "None" stops nothing. The staff is told.
- A name that was typed and has a box of its own on the form: the box counts.
- A "No" to "Other", where the patient has several different entries of that name: nobody can tell which one is meant, so none is ticked.
- What the patient took off a box that was filled from the chart: none is ticked. The staff reads the names, and asks.
- An entry of the chart counts as left out by the patient only when the form had shown it: it is older than the form.
- A typed name that the practice's list doesn't have becomes "Other" with these words, or is left out and named, by the two settings for it.
- A name that looks almost like another one is pointed out, for somebody to decide.
- Insurance that is typed without the field that picks one waits like a picked one, as with [the sheets](patient-forms.md): a person says who the subscriber is where the name doesn't tell.
- Who has an insurance from somebody else, and the form doesn't say how they are related: a person chooses it before it can be ticked.
- A form that was filled on a tablet or another device doesn't say what it had shown. So a box that isn't checked there is never ticked at the start.
- A Social Security number that the form shows masked is no answer.
- A form that is unfinished is never imported.

## Differs from the window, on purpose

| What | Why |
|---|---|
| On a signed form an age that hangs on a date field counts by the form's own day, and no longer by today | Else what a guardian signed would be gone from the page once the patient is of age. While an unsigned form is filled, today counts, as before |
| A changed answer takes an earlier signature away with the save, and not at once | The page says so beforehand, and an answer that is put back leaves it |
| Hidden answers are named | So that the staff knows of everything that the form keeps |
| By itself an import only fills what is empty and adds allergies and problems ([above](#what-goes-by-itself)) | Decided on January 1, 2027. The Windows app gets the same with its next version |
| Everything that is missing is named at once | The window names one after the other |
| The size of letters of a single field isn't followed | All are large enough to read and to tap. Labels keep their sizes |

## Left out

| | Why |
|---|---|
| Print, Save to Images | They need a PDF of the form as it is stored, which the web server is to make |
| A signature pad | It comes with [the helper](../helper.md) |
| The built-in forms | The window for a new one offers the practice's own, as before |
