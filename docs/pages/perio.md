# Perio Chart

Id `perio`, address `/patients/{PatNum}/perio`, phase 3, size L. It belongs to the patient's Chart. Parts and words as in [ui.md](../ui.md).

![The perio chart of an exam with two earlier ones, and the indexes beside it](../images/page-perio.png)

Read from the Windows app at 87620d5e0d, version 1.0.4. Files: **CP** = `OpenPmsDental/User Controls/ContrPerio.cs` with its parts `Direction` and `Voice`; **FP** = `OpenPmsDental/Forms/FormPerio.cs`
with `AutoSave` and `VoiceCharting`; `FormPerioEdit`, `FormPerioGraphical`, `FormPerioSetup`; the rules in `PerioMeasures`, `PerioExams`, `PerioAutoSave`, `PerioSaves`.

**Status.** Built: the chart with everything around it, the graphical chart, and Voice Charting, in `web/src/modules/perio`. Voice Charting was not yet walked with a real
voice: the sound was made up, and so were the words that the transcription gave back. Each mark has a shape of its own beside its color, on the page and on paper, as in the Windows app (plaque a block, calculus two, bleeding a drop, suppuration a ring), so that
one knows them without their colors.

| File | What |
|---|---|
| `places.ts` | Sections, rows, 48 columns; which tooth, side and site each place is |
| `advance.ts` | Which place comes next; the arrow keys |
| `chart.ts` | The numbers and marks of an exam, from the API's readings and back; auto CAL, auto Att Ging |
| `entering.ts`, `keys.ts` | What each key does; dragging, selected teeth, Undo |
| `red.ts`, `exams.ts` | Red numbers, Count Teeth, indexes, comparing; earlier exams |
| `saving.ts` | Keeps one exam while it is typed: when it is saved, and what becomes of a save that fails |
| `opening.ts` | The patient's chart is opened first |
| `usePerio.ts`, `actions.ts` | All requests; what can be done, and why not |
| `view.ts`, `PerioGrid.tsx` | What is drawn, and the chart itself |
| `graphical/` | The exam as a drawing: what is drawn where (`scene.ts`), with the teeth of the shared tooth chart; on the page, on paper and for Images |
| `voice/` | Voice Charting: cutting speech into phrases (`cutter.ts`), what may be entered and what not (`session.ts`), the exam for it and back (`onChart.ts`), the panel |
| `picture.ts`, `filing.ts` | Save to Images: the chart as a picture of one size, whatever the window is, and how it is filed |
| `Perio.tsx`, `Cards.tsx`, `Panels.tsx` | The page, what stands beside the chart, Edit Perio Date and Numbers in red |

## What it shows

### The chart

Four sections from top to bottom, the patient's right at the left: upper facial, upper lingual, lower lingual, lower facial. Three places for a tooth: distal, middle, mesial, from the
outside in.

| Row, from the teeth outward | Upper facial | Upper lingual | Lower lingual | Lower facial |
|---|---|---|---|---|
| Mobility, one for a tooth | yes | | | yes |
| Furc | yes | yes | yes | yes |
| auto CAL | yes | yes | yes | yes |
| Ging Marg, or Recession | yes | yes | yes | yes |
| auto Att Ging | yes | | yes | yes |
| MGJ | yes | | yes | yes |
| Probing: the earlier exams, the oldest next to the teeth, then the one that is shown | yes | yes | yes | yes |

- **auto CAL** is probing and margin together, **auto Att Ging** is MGJ less probing. Each only where both are there. Shown only, never saved.
- **A margin above the enamel** is saved as 100 and the millimeters and shown as `+2`. It counts as -2.
- **Recession** in place of Ging Marg: when the practice chose the word (`PerioRecessionInsteadOfGM`) and no margin of this exam is above the enamel.
- **Marks** at a site of probing: bleeding, suppuration, plaque, calculus, in the practice's colors (Definitions, *Misc Colors*), each with its own shape (`PerioMarks`): a block, two blocks, a drop and a ring for plaque, calculus, bleeding and suppuration.
- **An implant** has an `i` behind the tooth's number (`ImplantTeeth`). Teeth are written as the practice writes them.
- **Skipped teeth** are gray.
- **Earlier exams:** up to five rows of probing. In the other rows, where this exam has nothing yet, the last exam with such a reading of the tooth shows in gray; an empty site of that
  reading stays empty. *Show previous exams* and *Show previous probing values* switch these off; the second counts only with the first.

### Beside it

| What | How |
|---|---|
| Exams | Date, provider, note (five lines or 90 letters, then `(...)`). By date, then by number; the last one opens |
| Exam Notes | Of the exam that is shown |
| Index | On how many of 100 sites each mark is: six sites for each tooth that isn't skipped, rounded down |
| Numbers in red | For each kind the limit and on how many teeth. Probing, Ging Marg, CAL, Furc and Mobility are red from the limit up, MGJ and auto Att Ging from it down. auto Att Ging may have no limit, and is never red then |
| Advance Sequence | Maxillary First or Facials First |
| Current Direction | Left, Right, and whether that is Forward or Reverse |
| Plaque Index History | New: the plaque index of the exams before |
| Against the exam before | New, beside the drawing: sites that are deeper, less deep, and red ones |

## Entering

**Maxillary First:** teeth 1 to 16 facial, 16 to 1 lingual, 32 to 17 facial, 17 to 32 lingual. **Facials First:** 1 to 16 facial, 17 to 32 facial, 32 to 17 lingual, 16 to 1 lingual.
Skipped teeth are passed; MGJ passes the palate, mobility everything lingual. An exam opens at the first tooth that isn't skipped.

| Key | Does |
|---|---|
| `0` to `9` | Enters the number and goes on |
| `Ctrl` with a number | 10 more; in the row of the margin: above the enamel. So does the button **10** for the next number |
| `B` or space, `S`, `P`, `C` | Bleeding, suppuration, plaque, calculus; again takes it off. It belongs to the number typed last: at an empty place it goes to the one before, and the cursor stays |
| `.`, `G`, `J`, `F`, `M` | To the row Probing, Ging Marg, MGJ, Furc, Mobility of the same tooth and side |
| `Backspace` | One place back, and its number goes. Marks stay |
| `Delete` | The number under the cursor goes |
| Arrows | One place or row. Past what is worked out and earlier exams. They never change the direction |
| `Ctrl+Z` | New: undoes the last number or mark, and the cursor goes back with it |

- **A click** sets the cursor and the direction: Left in the facial rows, Right in the lingual ones. Places that take no number can't be clicked.
- **Dragging** selects places of one kind of row, without skipped teeth. One number or mark then goes into all of them, and the cursor stays.
- **A click on tooth numbers** selects teeth. A mark then goes on all six sites of each, or off when all have it. **SkipTeeth** skips them, or takes them in again.
- **Triplets:** each number goes in three times, each mark goes on to the next place, arrows and Backspace go by three.
- **Ging Marg +:** numbers in the row of the margin are above the enamel.
- **Left and Right:** a chosen direction holds for entering and Backspace until entry leaves the section.
- **Somebody without the right** sees the chart and can't type.

### Undo

New in both programs. `Ctrl+Z`, or **Undo** under "…", takes back the last number or mark, and the cursor goes back to where it was. Again takes back the one before, as far as to
where the exam was opened; what somebody else entered, or what came with another exam, it doesn't touch. It is saved as any other number. Without `PerioEdit` for the exam's date it
can't be used. Nothing is asked and nothing is set up for it.

## What it checks and asks

| When | Check or question | Who |
|---|---|---|
| Add, Default, Copy | `PerioEdit` for today; Copy also `PerioEditCopy` | Page |
| Add | While today's exam shows and is empty, no second one is made, and the page says so. Beside an exam of today with numbers: "An exam of today is there. Add another one?", beginning at Cancel | Page |
| Typing, notes, Edit Perio Date, SkipTeeth, Delete | `PerioEdit` for the exam's date | Page, API |
| Copy | No exam: "Please use the Add button to create an initial exam." Otherwise "A copy will be made of the previous exam. Continue?" It copies the last exam, whichever is shown | Page, API `no_exam` |
| Default | "You have not set up a default exam. Please click Setup to set up a default exam." | Page, API `no_default_exam` |
| Delete | "Delete Exam?" | Page |
| SkipTeeth | "Please select teeth first." | Page |
| Anything of an exam | "Please select an exam first." | Page |
| Edit Perio Date | A date that is none, or empty | Page |
| The limits | `Setup`. Nothing goes below 0; auto Att Ging has no limit below that, and 20 at most | Page, API |
| Save to Images | "No image category set for tooth charts in definitions." | Page |

Every save is asked by the API again. Which teeth a new exam skips is the API's to know: those of the last exam; of a first exam, or where the practice wants it always, also the missing
ones without the implants.

## What it saves

| What | Operation | With |
|---|---|---|
| Numbers and marks | `savePerioExam`: each kind and tooth that changed, whole; the marks go with probing | `If-Match`, `Idempotency-Key`, `Openpms-Screen` |
| Add, Default, Copy; readings of an exam that somebody else changed | `createPerioExam`, by `Kind` | `Idempotency-Key`, `Openpms-Screen` |
| Skipped teeth | `setPerioExamSkippedTeeth`, all of them | All three |
| Notes, date, provider | `updatePerioExam`, only what changed | `If-Match`, `Openpms-Screen` |
| Delete | `deletePerioExam` | `If-Match`, `Openpms-Screen` |
| A limit | `savePreferences`, with the value that was seen | `Idempotency-Key` |
| Sequence, previous exams | `setUserOdPrefs`: `PerioAutoAdvanceFacialsFirst`, `PerioCurrentExamOnly`, `PerioShowCurrentProbingOnly`; the same rows as the Windows app's | `Idempotency-Key` |
| Save to Images | `uploadDocumentFile`, `createDocument`, both with `Origin` `PerioChart` | `Idempotency-Key`; one `FileKey` for a picture |
| Print | What was typed is saved first; then the web server's paper of the exam, with the chart's two switches ([web-server.md](../web-server.md#papers)) | |
| It was printed | `logPrinting`: `PerioChart`, `GraphicalPerioChart` | |

Each save answers with the chart as it is after it, so nothing is read because of one's own saves; what a colleague changed meanwhile is read when the save is over. A new exam whose answer
was lost is sent again as it was, with the same key, and nothing else goes in its place: after Add, Copy and Default the page waits under a question; where readings became a new exam, the chart is read first.

The page opens the patient's chart first, as the Chart module does (`getChartModule`), once for each time that somebody enters it with a patient, and not again for who comes from
the Chart. When that is refused it shows why and reads nothing else. Then everything is read with `getPerioChart`.

**When.** After each number. While a save is under way the next numbers wait and go together. Where the practice has switched saving while charting off (`PerioAutoSaveSeconds` 0), and in any
case before another exam, Add, Default, Copy and SkipTeeth, and on leaving the page.

| What comes back | What happens |
|---|---|
| Somebody else changed or deleted the exam (412, 404) | Nothing of theirs is written over. All that is shown becomes a new exam, with the same date, provider, note and skipped teeth, and one goes on typing there: "Another user changed this exam. Your readings were saved as a new exam." |
| Refused, or the server is away | What was typed stays. It goes with the next number, or with **Save** |
| The answer was lost, or the server had a fault while it saved | Nothing is sent again by itself. The chart is read: with the readings in it, all is well and one goes on; without, it says that they weren't saved, and a person presses **Save** |
| Another save on the same record (`record_busy`) | Tried again twice |
| A note that somebody else has changed too | Both are shown. Where the other changed something else, Save puts one's own beside it |
| The exam of a note, date or provider was deleted | "This exam was deleted meanwhile", with the words that were typed |
| No answer to a note, date or provider | The chart is read: with them in it they are saved. Without, it says that they may be |
| The browser is closed while a note or a number waits | The browser asks, and it is sent meanwhile |

Another exam, or Add, doesn't come before the numbers are saved. A colleague's numbers show by themselves while nothing of one's own waits, and the cursor stays.

## The page

- **The chart has the keyboard** when the page opens, when another exam comes, and after each button, so that one types at once. While somebody types into a field or a panel the
  keys belong to that. On a button the numbers and letters still go into the chart, the arrow keys and the space bar don't.
- **The title** says where the cursor is and when the last number was saved: "Tooth 25, facial · saved 9:12 AM".
- **Add** is the filled button, everything else stands under "…", with the reason or the permission where it can't be done.
- **Tooth numbers** are buttons: one stop for the Tab key in each jaw, arrow keys from tooth to tooth, the space bar selects.
- **The marks** in the card Index are buttons too.
- **The rows grow** with the window. Two earlier exams always have room, up to five where the window is high; then the chart is scrolled. Where it isn't wide enough, or a panel is
  open, the cards go below the chart.
- **An exam that was left halfway goes on after its last number.** The title says so, "Goes on at Tooth 25, facial", and **Begin at tooth 1** leads to the first tooth that isn't skipped. The old window begins there each time, where the next numbers take the place of those that are there.
- **At the last place** the cursor stays, as in the old window, and another number replaces the one there. The line beside the title says so.
- **The pad's first line** is large: the tooth and side where one is, the last three numbers, and Undo. While Voice Charting listens it isn't there, as the voice's card says the same; paused or stopped it is back.
- **On a tablet** a number pad stands beside the chart: 0 to 9, 10, back, and the four marks. Where the chart has the whole width, as on a tablet that is held upright, the pad stays at the
  bottom of the screen for as long as one is at the chart.
- **On a phone** the numbers keep the size that one can read, the chart goes sideways, and the names of the rows stay. Wherever the chart is larger than the screen it follows the cursor.
- **For those who hear the page** the chart is a grid, and the place where the cursor is says its row, tooth, side, site, number and marks.

## Where each old function went

| Old function | New place |
|---|---|
| Add, Graphical | The same buttons |
| Copy, Default, Delete, Copy Note, Save to Images, Print, SkipTeeth | Under "…", by the same names |
| Double click on an exam | The same, and **Edit Perio Date** under "…": a panel |
| Exam Notes | A card; saved when one leaves it |
| Show previous exams, Show previous probing values | In the card Exams |
| Maxillary First, Facials First, Left, Right, Forward/Reverse | In the card Advance Sequence |
| Triplets, Ging Marg + | The same card |
| 0 to 10, Bleeding, Suppuration, Plaque, Calculus | Keys; buttons on a tablet |
| Calc Index % | Left out: the indexes are always right |
| Count Teeth | The numbers are always right. Under "…" it says which teeth |
| Arrows at the limits | **Numbers in red** under "…": a panel, which also names the teeth |
| Edit Color at the four marks | Setup > Definitions, *Misc Colors*; `setup-chart` leads there |
| Setup | `setup-chart` |
| Listen, Start Voice Charting | **Voice Charting**, see below. Without this computer's own speech recognition |
| Bola AI | Only in the Windows app: it starts a program on the computer |
| Graphical Perio Chart: Print, Save, Setup | The switch **Graphical** puts the drawing in the place of the numbers. Print and Save to Images then take the drawing. Its colors are in `setup-chart` |

## Voice

**Voice Charting** hears readings through the practice's own transcription computer, as the Windows app does. The page cuts what is said into phrases at each pause, each goes out and
comes back as text (`transcribeSpeechPhrase`), and the API says what it means (`readPerioPhrase`): readings, marks, skipped teeth, moves, and what has to be said first. So both programs
can hear the same. The sound and the words are in memory only.

**What is never entered.** A wrong number on a chart is far worse than one that is missing.

| | |
|---|---|
| A phrase begun before somebody clicked another place or typed | It says so; the next one goes to the new place |
| An answer that comes after a click, a colleague's change or another exam | It is thrown away, and the phrase read again as one of before |
| Anything after the end, after a sign-out, or after the page was left | It says that the last words were not entered |
| Anything while a question stands over the chart | |
| Anything but an answer while the voice's own question stands: a second exam of today | It says so, and that the question is still open. Once it goes on, the tooth and side are said first if numbers were said meanwhile |
| What was said for a new exam that wasn't added, after a refusal or a lost answer, or for today's when it can't be shown | It says so, and asks for the tooth and side |
| More, once the chart doesn't show what was entered | It stops |

**What one sees.** In this order: what was heard, the numbers with the tooth and side where they went, **Undo** beside them, and below that where the next ones go, or in red what has to be
said first. The last numbers have a ground of their own in the chart, and those to look at have a frame. Pause, Back, Next Tooth, Repeat and Stop are buttons and words.

**"New perio exam" said aloud** does what the button Add does. An exam of today that is still empty is enough, and it says so. Beside one with numbers it asks on its card, and aloud where this
computer has a voice of its own: "There is an exam of today with 84 numbers. Go on with it, or begin a new one?" The answer is "go on" or "new one", said as the whole phrase, or one of the
two buttons; the keyboard begins at going on. Yes and no are no answer to it, nor is the command said once more. The microphone is closed while the question is said, and what was said before is no
answer. Going on shows today's exam, at the place where one was. "Copy previous exam"
is asked about by the same words, beside an exam of today that is still empty too. All of this is decided on the page; the API hears of it only what it has to know of the place.

**Without the transcription computer** it says so before the microphone opens, and one types. The browser's own speech recognition isn't used, as it can send the sound to the browser's
maker. Repeat speaks with a voice of this computer alone; without one the readings are shown.

## Where the web app differs

| | Windows app | Here |
|---|---|---|
| Saving | Every 60 seconds or as the practice set it, and on leaving | After each number; 0 switches it off in both |
| A mark at the very first place, with nothing typed yet | Goes to the second place, and the cursor too | Stays where the cursor is |
| Count Teeth, Ging Marg | Counts a margin above the enamel, which isn't red | Counts what is red |
| A colleague changes the exams | The last exam shows, from its first place | The same exam stays, and the cursor |
| Mobility | Only the middle of a tooth can be clicked | The whole tooth |

## Related

[chart.md](chart.md) · [parity.md](../parity.md#chart) · [ui.md](../ui.md#the-chart)
