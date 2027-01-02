# Fill a form (`form-fill`)

**Address** `/forms/{SheetNum}` · **size** L · the windows Fill Sheet (`FormSheetFillEdit`) with Output Format (`FormSheetOutputFormat`) and the patient's image on a sheet (`FormSheetFieldEditPatImage`), and Fill Out eForm (`FrmEFormFillEdit`), which is in [eform-fill.md](eform-fill.md).

Read from the Windows app at 87620d5e0 (release 1.0.4), but for eForms.

**Status.** 2027-01-01. Sheets are built (`web/src/modules/forms/fill`), against made-up answers; not yet tried with the API's trial server. What else is missing is under [Left out](#left-out).

## Addresses

Numbers only. They come from [Forms](patient-forms.md), which also asks for procedures and appointment before.

| Address | What opens |
|---|---|
| `/forms/{SheetNum}?PatNum=` | A stored sheet. Without the patient, or with another one, the sheet says whose it is |
| `/forms/0?PatNum=&SheetDefNum=` | A new one from a layout of the practice, or with `BuiltIn=` from a built-in one; with `ProcNums=`, `AptNum=`, `ReferralNum=` and `LabCaseNum=` what it is about |
| `…&Body=3` | A new letter whose text somebody has written beside the Chart ([visit-summary.md](visit-summary.md#two-more-of-the-same-kind)): the number finds it in the memory of the page, and after a reload it is gone |
| `…&ScreenGroupNum=&ScreenPatNum=&ProvNum=` | The sheet of a screening, stored or new; without `PatNum` of somebody without a name. Save goes back to [the group](public-health.md#one-screening-with-a-sheet) |
| `/forms/0?PatNum=&From=&How=copy` | A copy of another sheet, with its answers, of today |
| `/forms/0?PatNum=&From=&How=prefill` | Its layout filled anew, with what the patient answered there. Is that layout gone, one chooses another one of its kind, and `&SheetDefNum=` names it |

The patient is [opened first](communication.md#operations), and nothing of the sheet shows before. A new sheet is stored only with Save, and goes on at its own number then.

## The paper

The sheet stands on its paper as the layout has it: every field at its place, as wide as there is room.

| Field | What one does |
|---|---|
| Text to fill | Type. A field that may grow gets higher and moves what is below, as on paper |
| Check box | Tick. Of those that belong together one at most is ticked |
| List | Choose |
| Chart for sealants, on the sheet of a screening | At each place of a tooth a list: S, PS, C, F, NFE, NN, as the legend on the paper says. Back teeth have three places, the others one. Nothing marked shows the surface faintly |
| Signature | Opens a larger box: sign by mouse, finger or pen; **Sign electronically** where the layout allows it. In a box for staff **Change User** lets somebody else sign in for it alone. A box for providers takes only a user who is linked to one |
| Printed text | Behind "…", **Change printed texts** |
| Image of the patient | A press opens it beside the paper: another image, its place and size, or Delete. **Add Patient Image** behind "…" puts one more on. See [Images of the patient](#images-of-the-patient) |
| Picture of the layout, table of procedures | They show |

**Tab** goes in the order of the layout, then to what it doesn't name, from top to bottom. The first field has the cursor.

**Beside the paper:** Description, Date time, Submitted (of forms that a patient gives in), Show Order In Kiosk, Internal Note.

**Each line ends where it ends on paper.** Lines, size of the letters, growth and what moves come from [the one measure](sheet-editor.md#the-same-on-the-screen-and-on-paper); this page has no rule of its own for them. Compared with the PDFs of four filled sheets: each line stands on the other.

| | |
|---|---|
| One text | The lines are drawn over the field, which holds the text in one piece and as it was typed. So marking, copying, Ctrl+Z and a screen reader have one text, and no line end of the paper gets into what is stored |
| While one types | The field that has the focus shows the text itself, broken by the browser, in the same letters and nearly always at the same words. When one leaves it, the lines of the paper are there again |
| A text that is too long for a place that doesn't grow | Gets smaller letters first, the same as [on paper](../web-server.md#papers); without room even then it goes on below its place on the screen |
| A text over the end of a page | Is one field here, as the pages are one long sheet |
| Without the measured font | Each line is made as long as it was measured |

## What one does

| Old | New |
|---|---|
| OK | **Save**: saves and goes back to Forms. An examination stays open; **Save & Close** leaves it |
| To Kiosk | The same |
| Fill it in the kiosk | **To Kiosk**, or **Hand to patient** on this tablet, see [below](#in-a-patients-hands) |
| Print, Create PDF, Email | **Print** at the top; **Create PDF** and **Email** behind "…". See [On paper](#on-paper) |
| Print/Email, which asks for the number of copies and to whom | No button of its own: **Print** and **Email**, one after the other. The browser asks for the copies |
| Unlock | At the top of a signed sheet |
| Auto Note, Pen, Eraser Tool, Reduce Font Size, Change Pat, Delete, UnDelete | Behind "…" |

- **A signed sheet is locked**, as the signature stands for every value in it. After **Unlock** the first change removes its signatures; who changes nothing leaves them. Description, dates, note and kiosk can be changed without.
- **What was signed just now** goes when a field is changed after it, and the page says so. So what somebody signed is exactly what is saved.
- **What the layout requires** is asked for with Save, and not for the kiosk.

## Images of the patient

After `FormSheetFieldEditPatImage` and `FormSheetFieldAdd`.

- **Change** shows the patient's images and mounts in Imaging's own picker (`getImagesToChoose` with `For=Sheet`). The sheet shows the chosen one at once, and its Save stores it with its category.
- **X Pos, Y Pos, Width, Height** in hundredths of an inch. X and Y from -100, width and height from 1, none above 2000, and the image ends on the last page.
- **Delete** asks, and takes it off the form only. It stays among the patient's images.
- Each of these takes the signatures away, as any change does. On a signed form an image that was only moved goes as a new one, since the API leaves a new place alone aside there.
- Not offered: on a locked form, in a patient's hands, for a form without a patient, before a change of the patient is saved, and where the practice keeps its images in the database.
- Turning and cutting an image is done in [Imaging](images.md), as in the Windows app.

## Saving

One save for the whole sheet, with only what has changed.

- **Changed by somebody else meanwhile:** the page asks before it overwrites that. Then all answers are saved as they show here, and not only what was typed here: a signature
  stands for what its signer saw. On a signed sheet that nobody has unlocked here the other person's answers and signatures stay. Of what stands beside the paper only what was
  changed here is written, so their note stays, and a form that the patient has finished doesn't go back into the kiosk.
- **No answer came**, or `save_in_doubt`: what one typed stays, nothing can be changed, and **Retry** sends the very same with the same `Idempotency-Key`. While the server is away
  it stays so, and nothing else can be saved beside it.
- **When nobody can say it any more**, as the session ended meanwhile or the server no longer has its answer: of a new sheet the page says to look in the patient's Forms, and goes
  on once somebody says that it isn't there. A stored one has its version, so the next save asks before it overwrites anything.
- **Refused:** the page says why, and everything stays.
- **Leaving** asks when something isn't saved, also in a panel beside the page.

## On paper

**Print, Create PDF and Email save first** what was changed, also where something required is still missing, and then take what is stored. When nothing was changed nothing is
saved, so whoever may not edit sheets can still print one. A new sheet goes on at its own number, and its paper opens there. When the save is refused or its answer is lost, no
paper comes; after **Retry** it does.

- **The paper opens beside the page**, in the same viewer as every other ([design.md](../design.md)). The page stays open after Print, as everywhere in the web app. The
  sheet keeps a width at which it can be read and moves sideways in its own place, and its card goes below it. The title is
  the kind of sheet and never its description, which people type. **Create PDF** has **Save a copy** too, and that is entered with `logSheetOutput`.
- **A sheet with a valid signature** may be refused by the web server until the API gives the drawn signature; the viewer shows the web server's words. A sheet that was filed as
  a PDF shows that PDF.
- **Email** opens [a new e-mail](email-compose.md) beside the page with the sheet attached. Its name there is the description with letters and digits only.

| Sheet | To | Subject |
|---|---|---|
| Lab slip | The laboratory of its lab case | The description |
| Referral slip, referral letter | The referral it was made for | "RE:" and the patient's name |
| Any other | The patient | The description |

An address that isn't known stays empty, and the page says why: the sheet doesn't say to whom the patient is referred, the referral is gone, or it has no e-mail address. The
patient's address never takes its place. A sheet that belongs to no patient can't be e-mailed from here.

**Copies in the patient's images.** They are made by the page after the save, as PDFs with the origin `Sheet`:

| When | Into which category |
|---|---|
| Save, Print, Create PDF or Email has changed the sheet, and its layout has "Copy to Imaging when saved" | The one that the layout names, unless it is hidden; else each with the use "Autosave Forms" (U). Without any such category there is no copy |
| A lab slip is printed, made a PDF or e-mailed, changed or not. With Email as soon as the e-mail opens | Each with the use for lab slips (B) |

- To Kiosk makes none. What a patient gave in on a tablet is copied once somebody of the staff has signed in on it again.
- **Refused:** the page says so and goes on, as the sheet itself is saved.
- **The server couldn't draw or take it:** a bar says why, and waits for **Retry**. When the sheet is saved again meanwhile, the newer copy takes its place.
- **No answer came:** a bar says so, and **Retry** sends the very same again, so no second copy comes of it. Nothing else sends it again. A refusal of that try alone, as when the server is away, leaves the bar there. Save
  waits for that before it goes back to Forms; closing the bar goes on without the copy.
- A copy on which a part of a text would be missing is made only after somebody was asked. With Cancel there is none, and the page says so.
- A sheet that was filed as a PDF gets none.

## In a patient's hands

**Hand to patient** is there for what a patient gives in and for whatever has a box that they may sign. What the staff has done so far is saved first. A field that still
holds the number of an auto note is saved with its text then, also when nothing else was changed, so that the patient reads and signs what is stored. Then the browser shows
the paper and nothing else of Open PMS ([design.md](../design.md#3-sign-in-and-sessions)).

- **The web server holds the browser to this one sheet** ([web-server.md](../web-server.md#in-a-patients-hands)): one save of its number, and the files of its pictures to read. Another sheet, another
  patient, any other address and a second save are refused, in every tab. Of the sheet itself it takes the answers of the patient's own fields and what they draw in their own box, and nothing else. A new sheet is saved first, as only its number says which one it is.
- The patient fills the fields and signs by hand, with **Done** at the end. It saves with `InKiosk`, so the API takes no signature by a button and clears none. The session ends
  with it, and somebody of the staff signs in.
- **Done without the patient's signature is asked about:** "You haven't signed yet", beginning at **Sign**, which leads to their box. Who gives it back unsigned may do so, as not every layout
  requires it, and the staff then reads "The patient hasn't signed it, and gave it back so."
- **Whose box it is** (`whose.ts`). The API knows the practice's boxes and nothing else, so it goes by the label at the box: the words for the mobile layout, else the short text below the line or above it. An escort, a driver, a
  witness or an interpreter never signs for the patient; a parent or guardian does; a box for another visit, such as a try-in, isn't asked for. Boxes that name the patient count before those whose label says nothing, and of
  several that say nothing one is enough. A layout whose label doesn't say whose box it is can't be told apart, so the page never says "signed" alone: as long as a box is empty it says which are signed and which are empty,
  by their labels: "Signed: Patient's signature. Empty: Escort's signature." A stored consent, and any form that was given in, has that beside its name, and **Not signed by the patient** where theirs is missing. The Chart's row of a
  consent says "(not signed)" when no box is signed and "(partly signed)" when some are, as its answer doesn't say which. The list Forms can't say it: its answer knows signatures of documents only.
- **What a consent leaves open** is asked about before it is handed over, before it goes to the kiosk, and when it is saved with a new signature: "Tooth number(s): nothing is entered there. Hand
  over anyway?", beginning at **Go back**. A question and no wall, as a line may be for somebody else. Other forms are for the patient to fill in, so nothing is asked there.
- What is signed already can't be changed there; an empty box can still be signed. Boxes for the practice and for providers say "Our staff signs here", and nobody asks the
  patient for them.
- **Given back without Done:** what the patient typed is still on the page when the same person signs in again, and the page says that it isn't saved.
- **After 30 minutes**, or later when the patient asked for more time, it goes back in the same way. The patient reads "Thank you. Please give this back to our staff.", and only a sign-in leads on.
- **When it can't be saved**, the patient reads only to give it back; the staff reads why.
- A form with more than 20 pictures can't be handed over. The button says so.
- **Nobody signs what they can't see.** When a picture of the form can't be read, "A picture of this form is not shown." stands at each signature, and above the paper it is said once, and the form can't be handed over. If it happens only in the
  patient's hands, they see "This form can't be shown right now. Please tell the front desk." and nothing to sign. Mounts and tooth charts count too, as this page can't draw them yet. A picture that is gone
  from the practice's files leaves its place empty and stops nobody, as in the Windows app.

## Operations

| Operation | For | Permission |
|---|---|---|
| `getAccountModule`, else `getFamilyModule`, else `getChartModule` | [Opening the patient](communication.md#operations) | The first that the person has |
| `getSheetWhole`; `getSheet` when the address names no patient | A stored sheet | Any module's; Family's or Chart's |
| `fillSheet` | A new one, and Pre-Fill | Any module's |
| `saveSheet` | Save, To Kiosk, Done of a patient, Change Pat, UnDelete | A new one: anybody. A stored one: `SheetEdit` with its limit by the date, unless its layout passes that; who has just made it here goes on without |
| `deleteSheet` | **Delete**, after a question | `SheetDelete` |
| `getPracticeFile`, `getDocumentFile` | Pictures of the layout and of the patient; kept nowhere | As the sheet |
| `logAuditLines` | From which sheet it was copied | Anybody |
| `/app/papers/Sheets/{SheetNum}` of [the web server](../web-server.md) | The paper, for the viewer, the e-mail and the copies | As the sheet |
| `logPrinting` | That the paper was shown or printed | Anybody |
| `logSheetOutput` | That a PDF was created | Anybody |
| `getReferral`, `searchPatients` | The address and the subject of an e-mail about a referral | The referral's; the patient's |
| `uploadDocumentFile`, `createDocument`, `discardDocumentFile` | The copies in the patient's images | `SheetEdit`, or the patient |

Without `SheetEdit` a sheet can be read, and the page names what is missing.

**With keys:** everything on the paper by Tab, the space bar and the arrows; the pen and the eraser need a mouse, a finger or a pen, as does drawing a signature.

## Left out

| | Why |
|---|---|
| A new referral letter with a tooth chart or a table of procedures | The Windows app keeps it as a PDF. Its Save, Print, Create PDF and Email say so |
| The drawn tooth chart, mounts (they can be chosen), and tables other than those of procedures | Their place on the paper says so. They stay as they are when the sheet is saved |
| Signature pads | They come with [the helper](../helper.md) |

## Related

[patient-forms.md](patient-forms.md) · [commlog.md](commlog.md) · [images.md](images.md)
