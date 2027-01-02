# How the web app looks and works

**What this is.** The interaction design of the Open PMS web app: how one moves around, finds things, works with lists, the appointment book
and the chart, and how somebody who knows Open Dental feels at home. How it is built is in [design.md](design.md). Every window with its new
place is in [parity.md](parity.md).

**Status.** Design, 2026-12-31. Built so far: the shared parts and the grid (`web/src/ui`), the frame, the search and Select Patient
(`web/src/app`). What is described here and not built yet is listed under [The frame](#not-built-yet). All names and numbers in the pictures are invented.

## Contents

1. [The leading idea](#the-leading-idea)
2. [The frame](#the-frame)
3. [Finding things](#finding-things)
4. [Pages, panels, dialogs](#pages-panels-dialogs)
5. [Addresses](#addresses)
6. [Several windows and monitors](#several-windows-and-monitors)
7. [The appointment book](#the-appointment-book)
8. [The chart](#the-chart)
9. [Lists and tables](#lists-and-tables)
10. [Theme](#theme) and [Keyboard](#keyboard)
11. [Five everyday tasks](#five-everyday-tasks)
12. [Where the web way differs most](#where-the-web-way-differs-most)
13. [For someone who comes from Open Dental](#for-someone-who-comes-from-open-dental)
14. [On a tablet](#on-a-tablet)

## The leading idea

The owner, 2026-12-31: *"It shouldn't just copy the windows screens as-is. It should navigates like a web app, but somebody familiar with od
can still easily find things and low learning curve."* ("od" is Open Dental.)

| It is a web app | It is familiar |
|---|---|
| Every patient, appointment, claim and report has an address. Back, forward, tabs and bookmarks work | The modules have their names and their order: Appointments at the top, Family, Account, Treatment Plan, Chart and Imaging as the tabs of a patient, Manage at the person's letters |
| Pages and side panels, edited in place. Few windows on top of windows | Open Dental's words: Account, Chart, Treatment Plan, Recall, Claim, Adjustment, Pinboard, Operatory |
| One search for patients, pages, settings and reports | The same colors and statuses in the appointment book, the same drawing of teeth |
| Links from each record to the ones it belongs to | The selected patient stays selected from module to module |
| Lists remember how somebody likes them | The same menus (Setup, Lists, Reports, Tools) with the same order inside |

**When the two pull apart:** the place and the word stay as in Open Dental; the way of working becomes the web's.

## The frame

![The appointment book with one visit chosen: beside it its status, time, procedures, estimate and balance, with Mark as arrived](images/page-appointment.png)

| Part | What |
|---|---|
| **Header** | **Appointments, Patients, Tasks, Billing, Reports, CRM**, the search, **New** (an appointment, a payment, a task, a note for the selected patient), alerts, the gear with **Setup, Lists and Tools**, and the person's letters: clock in and out, **Manage**, settings, switch user, help, log off. Where there is little room it gives way in this order: the program's name, the words of **Dictations** and the end of a clinic's long name; the word **New**, and the later ways go behind **More**; then the clinic and the dictations go into the person's menu; then only **Appointments** and **Patients** stand before **More**. It is measured, so it holds for any clinic's name (`app/room.ts`). On a tablet held upright the six stand at the foot |
| **The patient's header** | On each page of a patient: name, age, birth date, phone, number, status (picture, allergies and popups to come), **Call, Message, Add note, Schedule**, and the seven tabs **Overview, Family, Account, Treatment Plan, Chart, Imaging, Forms**: the old modules with their names and in their order. It is one line in Chart and Imaging and when the page is scrolled |
| **Another patient** | The arrow beside the name, or `Ctrl+P` anywhere. On pages that aren't a patient's the selected one stands below **Patients** in the header with the age, one click away; where the ways are at the foot, in a line below the header with age, birth date and number (`app/SelectedPatient.tsx`). **It is always there:** no width, letters or long name takes it away. A long name goes on in the next line; only below **Patients** its middle gives way |
| **Page** | One module or record. Its own toolbar stands where the Windows app has it, with the same names |
| **Side panel, right** | What one does *to* the thing on the page: an appointment, a payment, a commlog. The page stays in view and alive |
| **Menus** | Setup, Lists, Reports, Tools, Help. Each opens a page with sections and a filter, not a cascade. What File had is at the signed-in person's name |

The patient's row looks the same on every page, so one always sees whose record it is. Two rows, as in Open Dental: in one, a long name and the
menus would push each other away on a small screen.

**What isn't built yet** stands at its place in the menus and the tabs, marked "Windows app". Its page says what it does and where it is in the
Windows app. What is no longer needed stands at the end of its menu, with the reason.

Only a list with many columns scrolls sideways, and only in itself. `npm run look` checks that at 1280, 1024 and 820 pixels.

### The clinic one works in

With clinics the header has the clinic one works in, and the way to another (without room for it the person's menu has both): one's own, and **Headquarters** for who isn't kept to some. One begins where the practice wants it
(`ClinicTrackLast`): where one was last; or where somebody was last in this browser, else in the clinic of the computer; or in one's own clinic. The views of the appointment book, one's tasks
and somebody new follow it. `useClinicHere()` of `app/clinicHere.tsx` is the only place that says which it is; 0 is the headquarters, and what a practice without clinics has. As money is booked
by it, it is never guessed: until it is known it is `undefined`, nothing begins that goes by it, and when it can't be read the header says so, with **Retry**.

A new payment, an income transfer and a card's charge go to the clinic that the practice's setting names ("Default Clinic for patient payments"): the one one works in, the patient's, or the
one one works in and at the headquarters the patient's. Only `paymentClinicOf()` of `app/paymentClinic.ts` decides that.

### Not built yet

The family and today's patients in Select Patient; saved lists; "In the Windows app" as a line on each page; the tour; changing keys.

### The patient

- **Select Patient** opens with `Ctrl+P` or `F2` as a panel, with the cursor in the field. One types part of a name, a birth date, a phone
  number, a patient number or a claim number in one field. The fields of the old window (Last Name, First Name, Phone, Address and so on) open
  below with **More fields**. Arrow keys and Enter choose. A form that only asks for a patient, for a referral source for instance, gets it from the same panel, and the patient of the pages stays
  (`<SelectPatient onlyAsks onSelect={…} />`).
  **Add Pt** and **Add Many**, and **New patient** under New, say "Patients come from the other program." where an HL7 definition sends them or eClinicalWorks is on in tight or full mode
  (`web/src/app/otherProgram.ts`); the old window hides its two buttons there.
- Recent patients and the family stand first. Patients of today's schedule are marked.
- **Changing the module keeps the patient.** From `/patients/912/account`, a click on Chart leads to `/patients/912/chart`.
- **Popups, restrictions and alerts** show as a bar under the patient, and as a question before the first thing one does where the practice
  set it so.
- **A medical alert is never cut off,** at any size: premedication, the urgent medical note, allergies and problems that are marked so stand there whole. They take the lines that
  they need and the header grows, with any letters and on any screen; the patient's age, phone number and the buttons give way first. Never "…" at the end of one as a page opens, and no number in their place. Who may not read them (`ChartModule` or `MedicalInfoViewed`) is told that they aren't shown, and never that there are none. Premedication and the urgent note they read all the same where an answer that the page holds anyway has them (the family, the account, the treatment plan, the day of the book). Where none has them and none is on its way (a page with such a read of its own gets a moment to begin it), the patient's row is read (`getPatient`, the smallest that has both): whether somebody needs premedication mustn't depend on the way one came to the page. Until something is known it says "Looking for alerts...", and where the read fails that they couldn't be read, with another try. `alertsAgree.test.tsx` holds that tile, card, panel and header never contradict each other. The Chart
  has them there too. On a phone they can need more than a third of the height: once the page below is scrolled, each keeps its first line, the allergies all their names, and a button or the top of the page shows them whole again. A panel that lies
  over the page begins below them.
- **What a patient has said on a form and staff have not looked at yet stands beside what the chart has,** by name: "From a form, not in the chart yet: Latex, Kiwi", with the
  way to the form. In the header those are the allergies, after the alerts of the chart; on Medical, in Patient Info and in a prescription each stands with its list. Meanwhile "No known allergies"
  and "not asked yet" don't stand there. Who may read the patient's alerts and not open the Chart (`MedicalInfoViewed` without `ChartModule`) isn't told by the server what waits: the header
  then says "What waits on forms isn't shown to you", always, as a plain line, and never nothing at all. Words and rules: `app/healthWaiting.ts`. With the server after 1.0.0 (`HealthWaiting` on `/eforms`).
- **"No known allergies" is said only when somebody has entered it** (`app/noAllergies.ts`), in plain letters. An empty list of allergies never reads like that.
- **Directions of a drug, a dose, a limit and an allergy's reaction are never cut off either,** in no list: the row gets a second line.

## Finding things

One search, `Ctrl+K`, from everywhere.

| One types | One gets |
|---|---|
| `samp` | Patients whose name fits, and pages with that word |
| `operatories` | *Setup > Appointments > Operatories*, and a line with its old menu path |
| `edit claim` | The window *Edit Claim*: what it did, and its new place |
| `aging` | The Aging report, and Tools > Aging |
| `claim 4471` | That claim. So with every kind of record that has an address of its own |

**How old names keep working.** The tables behind [parity.md](parity.md) have the old menu path and the old window title of every place. The
search reads the same tables (`tools/places.py` writes them for the page). So whatever somebody remembers from Open Dental leads to the new place.

**Where was this?** Each page has in its **?** menu: what it was called in the Windows app, where it was opened, what moved, and its keys.
During the first weeks a practice can show this as a line at the top of each page; each person can turn it off.

**Saved lists.** Each list (Recall, Claims, Tasks, a report) keeps its filters in the address and can be saved under a name: "My recalls, over 6
months". Saved lists stand at the top of their module. A bookmark in the browser works as well.

## Pages, panels, dialogs

![A claim as one page: how far it is, its procedures, its history and its payments](images/page-claim.png)

In the Windows app a window opens on a window on a window: Account, Edit Claim, the procedure's estimate, its override, and back. Here:

| Form | For | Examples |
|---|---|---|
| **Page** | A record people come back to, send a link to, or need the whole width for | Claim, Insurance plan, Chart, Report |
| **Section of a page** | What used to be a window opened from that record only | Claim > Payments, Claim > Attachments, Family > Referrals |
| **Side panel** | A short task during which the page must stay visible | Appointment, Payment, Adjustment, Commlog, Task |
| **In place** | One or a few values | A status, a note, a due date, a row of a setup list |
| **Dialog** | A question before something that can't be undone, or that needs an answer now | Delete, Break appointment |

**Rules**

1. Never two panels on top of each other. A panel can turn into its page (**Open as page**), and a page has one panel at most.
   It closes with its page. A panel that was opened from another one leads back to it. That one stays below it meanwhile, out of sight, with what was typed in it,
   and the cursor goes back to where it was. Only who goes to another page, or opens something else in the place of both, is asked about it.
2. A dialog never opens another dialog.
3. **Save** is at the same place everywhere: top right of a page, first at the left in the foot of a panel or dialog, and `Ctrl+S`. **Cancel** stands beside it, **Delete** at the right. In a panel
   it saves and closes, by the button as by the keys; one in which there is more to do afterwards says so (`onSave` answers `"stays"`). A status is saved at once, with
   **Undo** for ten seconds where the API can take it back.
4. Leaving with unsaved text asks once, by whatever way: a panel says it with `isUnsaved`, and a form, on a page or in a panel, with `useUnsaved`. A panel's X, Escape and Cancel ask when either says so, once, so that no `onClose` asks by itself; what only runs gives `useUnsaved` its own `question`, as it isn't "unsaved". What leads on by itself, after its save or after its own question, closes the panel first and goes then; one that can't close yet uses `useGoTo`. When a save got no answer and a later one is refused because the record has changed, that may be one's own save: then the page says so (`app/ownSave.ts`), and names nobody else; where what was typed is what is stored, it says that the save had arrived. Exactly the same save once more goes with the same key, and with the answers that were given to its questions (`useSaveAsking`); one changed letter or another version is another save, and is asked about anew. Typed text survives a lost connection and a log-off ([design.md](design.md#3-sign-in-and-sessions)).
5. What belongs together is on one page with sections. A list of sections at the left shows what is filled and what is missing.

How many windows became how many places is counted in [parity.md](parity.md#totals).

## Addresses

| Address | What |
|---|---|
| `/appointments/book?date=2027-01-12&view=3` | A day in one view |
| `/patients/912/account` | A patient's Account |
| `/claims/4471` | A claim |
| `/reports/aging?asOf=2026-12-31` | A report with its choices. A heavy one runs when **Run** is pressed |
| `/setup/appointments/operatories` | A setting |

- Numbers only, never a name. An address is of no use without signing in and the right to the record.
- **Back** goes to where one was, with the same scroll position and filter. Closing a panel is not a step; opening a page is.
- `Ctrl`+click or the middle button opens a second tab, as everywhere on the web.
- Somebody without the right gets a page that says which permission is needed.

### Who may be opened

The API says of each patient whether this user may open them (`MayOpen` of `searchPatients`): by the patient's clinic, and by the clinics of their appointments. The Windows app asks at some
places and not at others, and the web app does the same:

| Somebody comes to a patient | Asked? |
|---|---|
| In Select Patient, the search at the top, a field or a list in which one picks a patient | Yes. Who can't be opened stands there, and choosing them says why, in the words of the Windows app |
| By an address: a link, a bookmark, a reload, a new tab | Yes, before anything of them shows, and before they are the selected patient. The same words stand in place of the page |
| From a task, to its patient or its appointment | Yes |
| By another record that the window was opened with: a claim, a payment, an image, a form, an appointment, a lab case, a procedure, a plan to sign, a transmission | Yes, as soon as the record says whose it is, and before it shows |
| From a row that stands there already: a visit in the book, a recall, a report; a member of the family, the super family, a clone | No: whoever sees the row goes on with it |

If nobody can say it, the page stays closed, with **Retry**. In the code a page does nothing for it: `select(PatNum)` of `usePatient` is for a row that one sees, `<ShownPatientLink>` is the link
for it, any other address is asked about by the frame (`app/mayOpen.tsx`), for a record as soon as its page names the patient (`useWhose`), and `useMayOpen()` is for what leads to a patient by itself.

## Several windows and monitors

| | How |
|---|---|
| Two modules side by side | The **...** in the patient's header: **Open in its own window**. The two windows stand beside each other, also on two screens, and the second one can stay on its patient |
| A module on the second monitor | **Open in its own window**, or drag the tab out |
| Who follows whom | A window shows **Stays on this patient** in the patient's header when it doesn't go along. One opened from the menu follows the selected patient; one opened with `Ctrl`+click stays |
| Not mistaking the patient | A window that stays has a colored bar with a pin. Each window always shows name, age and picture |
| An X-ray full screen on the other monitor | The viewer's **Show on second monitor** |

Following works among the windows of one browser on one computer. The Windows app and the web app don't follow each other.

## The appointment book

What stays: columns by operatory, time down the side, the practice's views and what they show on an appointment, blockouts, production, the pinboard, the
waiting room, the day's notes. What is new is the look: all appointments have the same light blue, and a color says one thing.

- **The strip at the left** has the provider's color: full where the appointment needs them, pale where it doesn't. The same color is a dot at the head of the
  operatory and the narrow bar beside the hours, hatched where a provider is needed twice.
- **The name goes before everything.** Where it needs the whole line, the time stands before what is done. An amount stands beside the status or on the next line, and
  one that doesn't fit isn't there at all, as half an amount would be a wrong one.
- **The status** is a word with the dot of the practice's color. Where there is no room for the word, as on half an hour in a narrow column, only the dot stands.
- **What the view shows** stands below in the view's order and in its letters' colors. A view that colors by something else, such as being late or a color chosen for one
  appointment, shows that as a dot with a word.
- What nobody needs any more (dismissed, complete) is paler. Closed time and blockouts are gray, a blockout with the strip of its type's color.
- **Beside the book**: the waiting room, the pinboard, the day in figures, who works. One appointment opens in their place. Where there is no room, a button with the number of those
  who wait brings them over the book. The page isn't veiled then: one goes on working in it.
- **The week** leaves out the days at its ends on which nobody works and nobody comes.
- **The card** comes beside an appointment when the mouse rests on it, with the fields that the practice has chosen for it. A view or the practice can switch it off.

| To do | How | In the Windows app |
|---|---|---|
| Look at another day | The arrows beside the title; a click on the title opens the calendar with the steps of a week, a month, 3, 4 and 6 months; arrow keys, `T` for today | Buttons for each step |
| Look at an appointment | Click: it opens beside the book with the steps of the visit, procedures, balance, insurance, alerts | Click selects; the rest is in other modules |
| Change a status | The one blue button for the next step, the field **Status** for any other, or right-click | The list at the right |
| Move | Drag. The box shows time and operatory while moving. Or `M`, arrow keys, Enter | Drag |
| Longer, shorter | Drag the lower edge, or `+` and `-` | Drag |
| Move to another week | Drag onto **Pinboard**, or the menu; go there; drag it into the book, or **Put in the book** in its menu, then arrow keys and Enter | The same |
| Break, unschedule, ASAP, complete, delete | Right-click, or **…** in the panel: the old menu in the old order. What can't be done says why | The same menu |
| Make a new one | Click on a free time, or **Schedule** from Treatment Plan, Recall, Chart | Make Appt |
| Find a time | **Find a time** for what is on the pinboard: openings of its own provider first, marked in the book itself. **Take it** puts it there | Search |
| On a tablet | Tap; long press and move; the panel comes from below | |

**Unasked news** (a colleague moves something) slides into place. What somebody holds with the mouse at that moment isn't moved.

**No right to move?** The cursor says so before one drags, not after.

**With keys:** arrow left and right change the day, `T` is today, `F1` to `F12` the first twelve views. Up and down go from one appointment to the
next, Enter opens it, the menu key has its menu, with the statuses under **Status**. **List** shows the same day in words: who is waiting, who is seated, who comes later, who is done.

**Arrived with one click**, in the panel or by a right click. The API stamps the time where the practice has tied it to the status. **Undo** shows for ten
seconds; it does nothing if somebody else has changed the appointment since. Where the time was filled in, it needs the right to edit appointments.

**One window before an appointment is broken**, where the Windows app has up to three: why (missed or canceled, as far as the practice charts them), where it goes
then, and the charge with its amount, date, provider and notes. Who takes it from the menu finds both chosen. Otherwise nobody chooses missed or canceled for
them. The same questions stand in the window for Send to Unscheduled List, Delete and a move to another day where the practice wants an appointment broken before.

**The pinboard** holds what is on its way for as long as the window is open. An appointment stays in the book until it has its new place. Clearing one that never
had a place deletes it, as in the Windows app.

**Here now:** a day and a week as the practice's views show them, the cards beside the day, the list, the status, moving and lengths, by mouse and by key, with Undo; the
appointment's menu; the pinboard; the marks of preauthorizations and of the payer's history; blockouts; labels, cards and the schedule on paper; the confirmation text; one's own reminders up to today; the second copy of an appointment for its other
provider. The book opens with the view that the person used last, on any computer.

## The chart

- The same parts in the same places: tooth chart top left, progress notes below, entering treatment at the right, tabs for planned work.
- **Entering by mouse** stays: status, tooth, surfaces, button.
- **Entering by typing** is new: one line, `3 mo comp`, Enter. Tooth, surfaces, and a practice's own button name or a code. What was understood
  shows while one types. It is the quick way at a keyboard, and nobody has to use it.
- **Touch:** a tooth is tapped, and its surfaces are large buttons beside the teeth.
- The tooth chart can be made large, switched to primary or mixed teeth, and played back by date.
- Progress notes: one list, filtered by the chart views. A group note opens in place; a procedure's own note is edited in its panel. Signed notes show
  their signature. Nothing typed is lost when one goes to another patient; it is kept as a draft as long as one is signed in. It is in this page alone: closing the tab,
  loading the page anew and logging off ask first, and on another computer it isn't there.
- **Perio:** typing advances by itself in the order the practice chose.

## Lists and tables

One grid for all lists, because a practice program is mostly lists.

- A list is a card with rows, without lines between the columns; its heads are small and gray, numbers stand at the right. Rows are 44 pixels high, 32 in
  compact; a long list (Account, Progress Notes) begins with the small ones, and each person can change that at a column's head. Head and foot stay in view. Rows and cells have the colors of the practice, a long text may go on
  in a second line, and a note may stand below its row.
- **Selecting is as in the Windows app:** click, `Ctrl`+click, `Shift`+click, or drag over rows. A right click on a selected row keeps all that is
  selected. On a tablet there are boxes to tick.
- A double click or Enter opens. Arrow keys move, `Shift` with them selects a range, Space selects, `Ctrl+A` selects all, `Ctrl+C` copies as a table. Typing
  jumps to the row.
- **Columns:** a click on a head sorts, a second one turns it around. A drag moves the column, its right edge makes it wider, a double click on that edge
  fits it to its longest text. A column of numbers is as wide as its longest one from the start, its sum too, so that no amount is cut off. The head's own menu (right click, or the menu key) has all of this and hides and shows columns. It is remembered for the person.
- **What can be done with a row** is behind its **...** at the right, which shows when the mouse is there, and behind the right click, as before. **Several marked
  rows** bring a bar at the foot with what can be done with all of them.
- The first column can stand still while the others are scrolled sideways.
- A selection stays with its rows when the list is sorted or a colleague changes it.
- **Subtotals and totals within a list** are no records: keys, mouse and boxes pass them by, and sorting stays within the group above a subtotal.
- **What has no room in a cell** is underlined with dots. It shows when the mouse rests there, on a tap, and from the menu of the row (**More about …**).
- Filters above the list, kept in the address. Sums at the foot come from the API.
- **Export** and **Print** at the same place in each list, if one has the right.

## Theme

The owner, 2026-12-31: *"Also themewise don't copy Windows. Design it separately"*, and then: *"It needs to have a fresher look and look like a web app, but
retain the familiarity of open dental."* What stays from Open Dental is the words, the order of things, the drawing of teeth, and the practice's own colors where
they mean something.

- **Letters:** Figtree, from our own web server; the numbers stand under each other. Headings are larger and bolder, names of values small and gray.
- **Shapes:** buttons and segments are round, fields have corners of 10 pixels, cards of 12, with a thin line around them. Only what floats has a shadow.
- **One color: blue** (owner, 2026-12-31: *"Have a consistent color throughout and make it blue. It needs to look like app in a professional setting"*). The
  header, what one does, what is selected, tabs, icons, a person's letters: the same blue on every page, on white cards and a quiet ground. No area has a color of
  its own.
- **Any other color only says something, and is small:** red for what is overdue or dangerous, amber for what waits, green for what is good, each on a light ground
  with its word; a dot before the word of a status; the practice's own colors (providers, priorities, Definitions) as a strip or a dot.
- **Colors stand in `web/src/ui/tokens.css`** and nowhere else, which a test holds. All letters have a contrast of 4.5 to 1 at least, and a color never says
  something alone. X-rays lie on black in any theme.
- **Icons** are our own drawings, lines with round ends.
- **Three sizes:** comfortable, compact (more on the screen), and large for a tablet, where nothing one taps is smaller than 44 pixels. Each person chooses, for
  this computer.
- **Motion:** a panel comes in 150 milliseconds, and at once where somebody has switched motion off.
- **A page** has a title row (what it is, filters beside it, at the right one filled button at most and two others, the rest behind **...**), then one card for each
  subject. What can't be done stands there with its reason. One of a few things side by side is chosen by segments, one of more than five in a menu.

`/dev/parts` of the development server shows all parts.

## Keyboard

Familiar keys stay where the browser lets them be.

| Key | Does | In the Windows app |
|---|---|---|
| `F1` to `F12` | In Appointments: the practice's views in their order. In Chart: the chart views | The same |
| `Ctrl+P` | Select Patient | The same. Printing is at the **Print** button |
| `F2` outside Appointments and Chart | Select Patient | |
| `Ctrl+K` | Search | |
| `Alt+1` to `Alt+6` | Appointments, Patients, Tasks, Billing, Reports, CRM | |
| `Ctrl+S`, in a panel `Ctrl+Enter` too | Save. A panel closes with it | |
| In a field with a list: letters | The list opens with a search, and only the names with a word that begins with what is typed stay. The one whose own name begins so is marked. **No letter chooses another name:** what isn't there marks nothing, it says "Nothing found.", and `Enter` takes nothing. The same in a short list and in a long one | |
| In a menu: letters | The entry that begins with them. What fits none leaves every entry, and `Enter` runs nothing until an arrow or a fitting letter | |
| In a note: `Ctrl+D`, `Ctrl+Q`, `?` with an abbreviation, `Shift+F3` | The day; the Quick Paste Notes; the one with this abbreviation; capitals, small letters, Each Word. **Insert** at the note has the first two without keys | In a browser that closes with `Ctrl+Q` only **Insert** works |
| `Esc` | Close the panel; asks when something is unsaved | |
| `Ctrl+Alt+L` | Lock, or switch user on a shared computer | |
| `?` | The keys of this page | |
| `T`, `+`, `-`, `M`, `P` | In the appointment book, see above | |
| `Delete` | In Treatment Plan: delete the selected procedures | The same |
| `Alt+P` | In Treatment Plan: decide the predetermination of the selected procedures | `Space` in the column Predet |

- Keys without `Ctrl` or `Alt` work only when no field has the cursor.
- **What can't stay:** `Ctrl+X` opened a patient's referrals; in a browser it must cut text. Referrals are in Family and in the search. Keys a browser
  keeps for itself (`Ctrl+N`, `Ctrl+T`, `Ctrl+W`) are not used. `F5` shows the fifth view in the appointment book and the chart; `Ctrl+R` always
  reloads.
- **To be tried** in each browser (spike 5): whether all twelve function keys can be had. The views are also in the toolbar and in the search.
- The **?** page lets a person change keys.

## Five everyday tasks

How one counts: each click, each key command, each value typed is one step. The Windows counts are read from its source, not watched with people;
the [owner's test](plan.md#the-test-with-the-owner) checks both.

| Task | Windows app | Web app |
|---|---|---|
| 1. Check a patient in | 2 | 2 |
| 2. Make the next appointment from a treatment plan, two procedures | 7 | 5 |
| 3. Enter a payment, with a receipt | 5 | 4 |
| 4. Make and send a claim | 2 | 2 |
| 5. Chart one finding of an exam | 5 | 5, or 2 typed |

**1. Check a patient in** (the appointment book is open)

| Windows app | Web app |
|---|---|
| 1. Click the appointment | 1. Click the appointment. The panel opens: forms still missing, balance, insurance, alerts |
| 2. Click *Arrived* in the list at the right | 2. Click **Arrived** |
| To see the balance: click Account, and back | Seen already |

**2. Make the next appointment from a treatment plan** (Treatment Plan is open)

| Windows app | Web app |
|---|---|
| 1. Click Appointments | 1. Select the first procedure |
| 2. Click Make Appt | 2. Select the second |
| 3. and 4. In Edit Appointment select the two procedures | 3. Click **Schedule**. The appointment book opens beside, openings of the right length marked |
| 5. Click Save; the appointment is on the pinboard | 4. Click a time |
| 6. Go to the date | 5. Click **Save** |
| 7. Drag it to its time | |

The way over the pinboard works too, for those who like it.

**3. Enter a payment** (Account is open)

| Windows app | Web app |
|---|---|
| 1. Click Payment | 1. Click **Payment**. The panel opens, the account stays in view |
| 2. Choose the type | 2. Choose the type |
| 3. Type the amount | 3. Type the amount. What it pays shows at once |
| 4. Click Print Receipt | 4. Click **Save and print receipt** |
| 5. Click Save | |

**4. Make and send a claim** (Account is open, the work is complete)

| Windows app | Web app |
|---|---|
| 1. Click New Claim | 1. Click **New Claim**. The claim opens as a page; what is missing stands at the top, each with a link to its field |
| 2. Click Send | 2. Click **Send** |

Many at once: Manage > Send Claims > **Send all ready**, 3 steps.

**5. Chart an exam, one finding** (Chart is open)

| Windows app | Web app by mouse | Web app by typing |
|---|---|---|
| 1. Choose the status, for example Existing Other | 1. The same | 1. Type `eo 3 mo comp` |
| 2. Click tooth 3 | 2. The same | 2. Enter |
| 3. and 4. Click M and O | 3. and 4. The same | |
| 5. Click the button of the procedure | 5. The same | |

The status stays chosen, so a second finding takes one step less.

**The rule:** no everyday task may take more steps than in the Windows app. The five are run as tests in every release, with their steps
counted.

## Where the web way differs most

![The treatment plan with a new appointment beside it, which takes the procedures of the plan](images/page-plan-and-book.png)

| Before | Now |
|---|---|
| Treatment Plan, then Appointments, then the pinboard | Plan and book side by side; the plan's procedures travel along |
| Edit Claim with tabs and windows behind them | One page with sections; each section has its address |
| Setup as many windows | Setup as pages with one look: a list, and the chosen row beside it |
| Reports: a window for the choices, a window for the result | One page: choices above, result below |
| Tasks in a part of the main window | A panel that stays beside any page, and a page of its own |
| Messages that one has to close | A bar that says it and goes away by itself, unless one must act |

## For someone who comes from Open Dental

1. **First sign-in:** a tour of five stops (patient, modules, search, panels, where was this?), two minutes, can be skipped and called again.
2. **The search knows the old names.**
3. **"In the Windows app"** lines on each page while a practice wants them.
4. **Same order, same words.** Renaming something needs a reason written down in [decisions.md](decisions.md).
5. **What isn't built yet** still stands in its place in the menu, marked "In the Windows app", with the old path. So nobody searches in vain.
6. **Nobody's work is written over unseen.** `If-Match` is the version on which typing began, never that of the newest read, also where the page shows a colleague's change at once;
   and only the fields that were changed are sent. A deletion goes with the version that the question was asked about: what a colleague enters while the question stands isn't deleted
   with it (`useSure`). What one typed stays, theirs stands beside it, and only who saves again puts one's own in its place. `useForm` and `useBegun` in
   [web/src/app](../web/src/app/README.md) do it, and `tools/check_versions.py` finds saves beside fields of their own that take the version from elsewhere.
7. **No surprise:** a page isn't rearranged between versions without a line "What changed here".

**Checked by the owner.** Before a phase is called done, the owner does ten everyday tasks of it without help. What is written down: done or not, time, wrong
turns, where the owner stopped to look, words that were searched for. What this leaves open and how it is made up for:
[plan.md](plan.md#the-test-with-the-owner).

## On a tablet

| | |
|---|---|
| ![The appointment book on a tablet held upright, with the six ways at the foot](images/page-schedule-tablet.png) | ![The Overview of a patient on a phone](images/page-overview-phone.png) |

- The same addresses and pages; the six ways of the header go to the bottom, panels come from below, targets are 44 pixels.
- Made for chairside first: today's patients, chart, perio, images, signing, medical history, photos with the tablet's camera.
- Wide lists show the most important columns, the rest opens per row.
- What shows when the mouse rests on something is also reachable with a tap.

## Related

[design.md](design.md) · [parity.md](parity.md) · [plan.md](plan.md) · [decisions.md](decisions.md) · [obstacles.md](obstacles.md)
