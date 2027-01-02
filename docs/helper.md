# The helper

**What this is.** The design of the small Windows program that stands beside an X-ray sensor, so that X-rays can be taken from the web app. What it does and
doesn't, how it is paired and connected, how no image gets lost, what happens when something fails, and in which order it is built.

**Status.** 2026-12-31, designed and read against the Windows app's capture code; being built ([in which order](#in-which-order-it-is-built)). The owner: *"Yes,
build the small helper program for windows."* Why a helper at all, and against what it was weighed: [decisions.md](decisions.md#the-helper).

## Contents

1. [What it does and what it doesn't](#what-it-does-and-what-it-doesnt)
2. [Parts](#parts)
3. [Pairing](#pairing)
4. [Connection](#connection)
5. [Taking X-rays](#taking-x-rays)
6. [The locked store](#the-locked-store)
7. [Images that couldn't be filed](#images-that-couldnt-be-filed)
8. [What the person sees](#what-the-person-sees)
9. [Talking to the sensor](#talking-to-the-sensor)
10. [Drivers of 32 bit](#drivers-of-32-bit)
11. [The pipe to the sensor part](#the-pipe-to-the-sensor-part)
12. [Install, set up, update](#install-set-up-update)
13. [What it logs](#what-it-logs)
14. [When something fails](#when-something-fails)
15. [Threats](#threats)
16. [In which order it is built](#in-which-order-it-is-built)
17. [To be decided or found out](#to-be-decided-or-found-out)

## What it does and what it doesn't

| It does | It doesn't |
|---|---|
| Takes X-rays with a sensor on this computer, when the person at the browser beside it asks | Scan documents: scanners in the network are asked by the web server; scanners on USB aren't supported (owner, 2026-12-31) |
| Keeps each image locked on the disk until it is filed | Print: the browser and the web server do ([design.md](design.md#10-printing-and-pdf)) |
| Shows that the sensor is ready, for whom, and the last image | Show patients, charts or anything else |
| Updates itself from the practice's own web server | Keep a copy of the schedule (owner, 2026-12-31: server copy and printout) |
| | Ask for or change data of the practice. It can't |
| | Talk to anything but the one web server it was paired with |

**It makes no decision about an image.** It doesn't judge, improve, turn or scale it. What the sensor gives is what is filed.

Later jobs could be added to the same program (card terminals, other programs, a camera's button: [plan.md](plan.md#phase-4-images-and-the-helper)). Each needs
a decision of its own. The list of jobs is part of the program; a web server can't add one.

## Parts

```mermaid
flowchart LR
  subgraph PC["Computer with a sensor"]
    B["Browser"]
    subgraph H["Helper"]
      M["Helper<br/>connection, states,<br/>store, small window"]
      S["Sensor part<br/>64 or 32 bit,<br/>only TWAIN"]
      M -- "pipe" --- S
    end
    D["The sensor's driver<br/>and its own software"]
    S --- D
  end
  W["Web server"]
  A["OpenPMS API"]
  B -- "HTTPS" --> W
  M -- "HTTPS, always outward" --> W
  W --> A
```

| Part | Runs as | Why apart |
|---|---|---|
| **Helper** | The signed-in Windows user, started at sign-in, in the tray. One per computer | Sensor software shows windows, so a service in the background can't do it |
| **Sensor part** | A program of its own, started for a series and ended after it | A driver that crashes or hangs takes only this part with it. It is told no patient, only "take one", and opens no connection itself. The maker's driver runs inside it, though, and can do what the signed-in person can |
| **Updater** | A task of Windows with administrator's rights, once a day | The helper itself needs none |

Code: `crates/helper-protocol` (the messages, used by server and helper, and those on the pipe), `crates/helper` (the helper), `crates/helper-sensor` (the
sensor part: a crate of its own, as calling a driver needs `unsafe`, which is forbidden everywhere else). In it, what decides (the states of the source, the
order of a stop, the image) is safe code and runs on Linux, where a made-up TWAIN manager and source with every bad habit test it. Only its folder `win`
touches Windows, the TWAIN manager and its memory, and it decides nothing; on Windows the same tests run through it as well, in 64 and in 32 bit. Everything
but that folder, the key store and the window also runs on Linux.

## Pairing

**Once per browser and computer.** It answers two questions: which helper is this, and which browser is beside it.

1. The helper is installed with the web server's address. It makes a key pair in Windows' key store: in the computer's security chip (TPM) where there is one,
   and never exportable. It sends the public key to the web server.
2. The web server makes a code of eight letters and digits, and the helper's window shows it. It is good for 5 minutes and for one use. Nobody can know which
   code a wrong one was meant to be, so it counts against all that are open; after 5 a code is void, and its helper shows a new one.
3. Somebody with the Setup permission opens **Setup > This computer** in the browser on the same computer and types the code.
4. The web server keeps: the helper's public key, the computer's name, who paired it and when. The browser gets a mark, a cookie with a random number that
   scripts can't read, which says "this is the browser beside helper 7".

A second browser on that computer, or another Windows user's, does steps 2 to 4 again and gets its own mark. **Setup > Shared devices** lists all helpers, with
when each was last there, and **Remove** ends one at once.

**Where that is kept:** in a file of the web server's own. It holds public keys and names of computers, and of a browser's mark only the SHA-256, so who reads it
can't pretend to be anybody. A number is never given twice. If the file is lost, the helpers are paired again, and their images are still with them.

**Why a code and not "the same address in the network"?** Addresses change, and several computers can look like one.

## Connection

- **Outward only.** One HTTPS connection to the one address, upgraded to WebSocket. No port is open on the computer.
- **The web server proves itself** with its certificate, which Windows must trust. There is no "connect anyway".
- **The helper proves itself** by signing what the server sends it: a random number, its own number and the mark of the server's certificate. So a recorded
  answer is useless, and so is one given to another server. Certificates of clients aren't used, because browsers use the same address and would ask people to choose one.
- **Alive:** a sign every 10 seconds each way. After 30 seconds of silence both sides take the other for gone. The helper tries again after 1, 2, 4 and then
  every 30 seconds, a little spread, so that all computers don't come at once.
- **No connection at all** is the same for the person as one that is refused or falls silent: "No connection". A packet that is swallowed somewhere is never
  answered, so a try has a limit of its own: 5 seconds until the connection stands, 10 more until the server has said who it takes the helper for.
- **Images** don't go over this connection but as an upload of their own, with their length and SHA-256, so a large one never delays "stop". The upload shows a
  ticket that came with `send`: random, good for this image and this once. One image at a time from each helper, the oldest first.
- **Versions.** Each side says which versions of the protocol it speaks; the highest common one is used. Without one, no new series is started and the page says
  "The helper on this computer must be updated". **Giving over images it still has works with every version there ever was.**

**The messages**

| From | Message | With |
|---|---|---|
| Server | `welcome` | The version that is spoken, and the time, for a computer whose clock is wrong |
| Server | `start` | A key for the series; the device; the slots in order, or "single images"; the most bits the images may have; what to show: patient's name, birth date, mount; until when it is valid |
| Server | `target` | The whole list of the slots that come next (skip, retake, a slot that was clicked), and the take it was made for. Is the helper further, the list is passed over |
| Server | `again` | After a failure a person has looked: ask the source for the image again, go on without it, or end the sensor part, as the sensor's software doesn't answer |
| Server | `stop` | And why: End, signed out, another patient |
| Server | `send` | Give this image over now, with this ticket. The helper gives none unasked |
| Server | `filed` | This image is filed, and the document's number. Now its copy may be deleted |
| Server | `not_filed` | With the reason. The image stays |
| Server | `discarded`, `noted` | A person discarded the image, and that is in the audit trail; this note is in it |
| Helper | `state` | One of the states [below](#taking-x-rays), with the series, the number of the take, its slot and the next ones; whether it goes on [after the last slot](#taking-x-rays); and whether a test image is due, as the sensor's driver is another than the one it was taken with: until then 8 bits |
| Helper | `refused` | The series isn't begun: another one runs, it came too late, the disk is nearly full |
| Helper | `image` | An image is stored here: its key, series, slot, time, size, depth |
| Helper | `note` | Something that may stand for an exposure without an image, for the audit trail. Kept on the disk like an image until it is `noted` |
| Helper | `waiting` | At each connection: the images and notes it holds |
| Helper | `gone` | The image that was asked for isn't here |
| Server | `not_known` | No helper of that number is paired here, or not any more. It keeps its images until it is paired again |
| Server | `code`, `paired` | For the [pairing](#pairing): the code to show; the helper's number |
| Helper | `pair` | In the place of `hello`, when it isn't paired: its public key, signed with it, and the computer's name |
| Both | `hello`, `alive` | |

Every message of a series has a number that only grows. One that comes twice or too late changes nothing. The keys of series and
images are random, so that two servers, or one before and after a restart, never give the same.

## Taking X-rays

**Before the first exposure**

1. On the patient's Imaging page: **Mount / Acquire**, as it is called in the Windows app: a mount or single images. Needs the permission to create images.
2. The page shows picture, name, birth date, age, mount and provider, and a button that says it: **Start X-rays for Anna Sample**. It can't be pressed by Enter from
   the step before, nor by a pedal. A mount that wasn't made today is asked about.
3. The web server checks that no other series runs on this helper, and sends `start`.

**For each image**

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Opening: start
  Opening --> Ready: the sensor's software is open
  Opening --> Failed: no sensor, in use, no driver
  Ready --> Receiving: exposure
  Receiving --> Stored: on the disk, locked
  Stored --> Ready: next slot, or an extra after the last one
  Stored --> Stopping: End
  Ready --> Stopping: stop
  Ready --> Failed: the source ended without an image, and holds none
  Ready --> Held: it may hold one
  Receiving --> Held: broken transfer, not stored, source gone
  Stopping --> Held: it may still hold one
  Stopping --> Idle: nothing is left in the source
  Held --> Opening: Ask for the image again
  Held --> Opening: Go on without it
  Held --> Idle: End
  Failed --> Opening: Try again
  Failed --> Idle: End
```

1. **Ready** is said only when the source is enabled. Only if the source itself reports "sensor ready" do the words say so; otherwise they are "The sensor's
   software is open, waiting for the exposure", and never "armed". A wrong "ready" can cost the patient an exposure. Before each enable the helper writes a
   small record to the disk (series, take, slot) and removes it when the take has ended **and** every image of it is on the disk: a second image may come after
   the first. So it knows after a crash that an exposure may have been under way. If an image is given up, the record becomes the note of that. So it does,
   though the image for the slot is safe, if the take ends while one more was announced or the source may still hold one, or if it ends with a fault: nobody
   can know that there wasn't a second. The sensor part says each exposure and each image **before** anything of it can be lost (`state`, `may_hold`).
2. **Receiving.** The image comes from the driver to the sensor part and over the pipe to the helper.
3. **Stored.** The helper writes it, locked, and makes sure that it is on the disk. Only then does the sensor part tell the driver "got it", and only then
   does the next slot begin. If it can't be written, the transfer stays open and the image stays in memory, until a person's **Try again** has written it or a
   person has given it up. Until then: "do not expose". Before the person gives it up, the words say that the sensor's software won't hand it over again after that.
4. **On its way.** The helper uploads it. The web server gives the file to the API (`uploadDocumentFile`) and files it (`fileCapture`) **in the name of the
   person who started the series**, with the key that was made when the image arrived.
5. **Filed.** The API has answered with the document. The page shows the image in its slot. The helper gets `filed` and deletes its copy.

**What belongs to what is fixed at the start, not at the arrival.** An image goes to the slot that was the target when the sensor was made ready for it. If somebody
clicks another slot meanwhile, that is for the next image, and the page says so: "Next image: 3. Then retake: 2."

**Retake** moves the image to the side of the mount, never into the trash, and makes its slot the target again. **Skip** goes to the next empty slot.

**After the last slot the sensor stays ready.** An exposure that meets a sensor that isn't ready is one for nothing, and the patient gets another; an image too many does no harm. So for every mount, also for
one slot that is taken again:

- When each slot that was ordered is taken, the sensor is made ready once more, without a slot, and so after each image until **End**. The same when only skipped slots are left.
- Each image of such a take is an **extra**. It goes beside the mount, for the same patient, described "Extra 1", "Extra 2" and so on, in the order in which they came in this series. It is taken with 8 bits, as a file with more says which slot it shows.
- The web server gives the number when it first hears of the image, and keeps it until the sign-out. If it was started anew before the image was filed, the image waits for a person. It is filed under the same key, so there is never a second document of it,
  and is called "Recovered: Extra, number unknown".
- A slot that is ordered meanwhile comes at once: the sensor is taken back from the extra and made ready for the slot. If an exposure came just before, the image is the extra that the sensor was ready for, and the slot is next.
- An extra is never taken again or put back: another one is taken. It is due to nobody, so after a failure a slot that was ordered comes first.
- It ends as a series ends: End, another patient, sign-out, the page gone, or 30 minutes without an image. What comes after that goes to the unassigned ones, like any other.
- `start` asks for it (`extras`), and each `state` says whether the helper does it. A helper from before says nothing, and isn't ready after the last slot; the page then says that.

**One series at a time per helper, one helper per series.** The sensor belongs to one patient at a time.

**Held** means: the sensor's software may still have an image that isn't here. Nothing is enabled by itself from there, and no next slot begins. Some sources
hand their last images over again, but only those of their latest session: a new enable would begin a new one, and the image would be gone for good. So a
person chooses, *Ask for the image again* first, *Go on without it* second. After the second the slot is the target again, **unless it has its image already**:
no slot is exposed a second time without a person's Retake.

**If the connection goes away in the middle,** the series goes on: the patient sits there with the sensor in the mouth. The helper knows the slots, stores each image
and shows the last one in its own window. It starts no new series. When the connection is back, the images are filed.

**A series ends** with **End**, when the person signs out or is signed out, when the page is closed or turned to another patient for more than 30 seconds, or 30
minutes after the last image. Taking X-rays counts as use, so nobody is signed out between two exposures of a series.

**Disabling a source can lose an exposure that it is still reading out.** Some sources say of themselves that disabling is safe: a yes/no capability of the
source's own, whose number is a setting of the device. It is set before each enable, and counts only if the source took it. Without it the helper never
disables by itself; it only begins no new enable:

| | The source says that disabling is safe | It doesn't (the usual case) |
|---|---|---|
| The page is closed, another patient, the time is over, the person is signed out | Stop at once, in the right order | The running enable stays. "This series is over. Do not expose. Press End". What still arrives goes to the unassigned ones |
| A person presses **End** | Stop | First press: "If an exposure was just taken, wait until it appears". Second press: stop |
| Windows signs out, or the computer shuts down | Stop in the right order | The same, and a note for the audit trail: an image may have been lost |

**How many bits.** Decided before the source is enabled, and asked of it: what was set stays set in the source. An image for a slot with teeth is asked for
with up to 16 bits, if a [test image](#install-set-up-update) at that depth has passed with the same source, version and settings. Everything else is taken
with 8: single images, extras, slots without teeth or of one view that can't be told apart, and every device without such a test image. The web server knows
this and says it in `start`; the image itself says what it really has.

**The file that is made.** The helper stores and sends **the samples as the source gave them**, with their whole description: size, depth, which end is black,
byte order, resolution. The **web server** makes the file from it: a DICOM file (intraoral X-ray) without name or birth date in it from an image with more
than 8 bits, and a PNG, without loss, from one with 8. So the helper needs to know no teeth, both depths go one way, and the rules for the file are in one
place. Three of them:

- It must be certain which way round the values are. If 0 is white, nothing is turned round by guess: the file is made only if that was set for the device and
  confirmed by a test image.
- Samples of 14 bits are written as 16-bit ones, unchanged, and the 14 is noted.
- It is made so that the same samples give the same bytes. So an upload to the API that is repeated is the same document, also after the web server was restarted.

Some sources give an image for display beside the 16-bit one; then both are kept and filed as a pair, if the office has a category for originals. One that doesn't
fit the original (other size, turned without a word) is left out, and the original is filed alone: no X-ray waits because of it. Both apps show the same picture if both took it with the
same depth and the same settings of the source, and with the pair switched on in both.

## The locked store

**Rule: no image is ever only in memory or only on the way.** There is a copy on this disk until the API has said that it is filed.

| | |
|---|---|
| Where | `%ProgramData%\OpenPMS-Dental-Web\Helper\store`, for all Windows users of this computer, as the next person may be another one |
| One file per image | Its name is the image's key, a random number. In it, encrypted: the image, and what it belongs to (patient's number, mount, slot, who took it, when, device). No name |
| Notes and records | Kept in the same way, one file each |
| Encryption | AES-256-GCM with a key of its own for each writing; that key is locked with the computer's key, which Windows keeps (DPAPI). In pieces of 1 MiB, each bound to the image's key, its place and whether it is the last: none can be left out, moved or put into another file |
| Writing | Into a temporary name, pushed through to the disk, then renamed. At the next start a whole file under a temporary name is taken. One that was cut off is never taken for an image: it gets the ending `.broken`, stays, and is logged |
| A file that can't be read | Stays as it is, under its name, and is said in the window and the log: with Windows' key back, or the disk repaired, it may be read again. The helper never deletes it |
| Deleting | Only after `filed`, or when somebody [discards](#images-that-couldnt-be-filed) it. Never by age |
| Disk nearly full | Below 2 GB free no series starts |

**What the lock is good for, and what not.** It protects a stolen disk and a folder that was copied away. It doesn't protect against a program that runs on this
computer as a signed-in person: whatever the helper can open, such a program can open too. That is true for everything on that screen.

**Why not delete after the upload?** Because "sent" isn't "filed". Between them lie the web server, the API and its disk. Only the document's number counts.

## Images that couldn't be filed

An image goes into the chart by itself only as long as the person who started the series is signed in at this computer. The API asks for that. And only if it is
what was ordered: the web server compares patient, mount and user with the series it has started itself. Otherwise it waits under
**Unassigned captures**, on the Imaging page and as a count at the sign-in page of that computer.

| Case | What happens |
|---|---|
| Connection away, same person still signed in | Filed by itself when it is back |
| Person signed out, server restarted, helper restarted in the middle | Waits. Somebody with the right opens the list |
| The slot was filled by someone else meanwhile (`slot_taken`) | Waits; offered for the side of the mount |
| The patient was merged into another | Filed for the patient who was kept; the API names that one |
| The patient was deleted, the mount is gone, the category is missing | Waits, with the reason, and isn't tried again by itself. So also when the page took an empty mount back and an image came after all: it is filed in the chart by itself |
| The sensor handed an image over again, which may be the patient's before | Waits. Nobody is suggested as its patient. Only the page of the series that asked for it may [place it](#handed-over-again) |

**What one can do with it**

| | Needs | How |
|---|---|---|
| **Assign** to the patient it was taken for | Create images | Shows picture, name, birth date, time, who took it; one click. Into its slot if that is still empty, else to the side of the mount |
| **Give to another patient** | Edit images | Nobody is suggested. One searches for the patient, sees both names and birth dates, types a reason. Logged for both patients |
| **Discard** | Delete images | A reason; logged first (`logCaptureDiscarded`), then deleted |

It keeps its key when it is filed, so an answer that got lost doesn't make two documents: the API answers with the one that is there. The list shows the
images of all helpers that are connected, and says which computers aren't. After 7 days the count turns into a warning for the office manager.

### An incomplete image

An exposure was made for it, and it may do as it is. So it goes the way of every other image, as in the Windows app since version 1.0.4:

- **Into the slot it was taken for**, and the next image into the next slot. By itself only for who began the series, as above.
- Its description is "Incomplete image"; after another one, such as "Recovered: Slot 3 - Incomplete image". The line in the audit trail says how many rows are missing: "incomplete (210 of 1300 rows missing)".
- In the picture **slanted stripes** stand where rows are missing: in the gaps, and below as far as the sensor had announced. Nothing in an X-ray looks like them, where black could be taken for a part of it.
- The page says that nobody exposes the slot again before the dentist has looked at it, and asks before a **Retake**.
- The API takes the description together with the image, in one save, from the version on whose `getCapabilities` lists speech recordings. To one before it the web server gives it right after the filing (`updateDocument`), and writes
  over none that is there. If that fails, the image is filed all the same and the series goes on. The page says that the chart lacks the words, and nobody is asked to expose again for that.

If its slot can't be given any more (the mount is gone, somebody has filled it), it waits under Unassigned captures like any other, and the page says both. There a person must say that it is
wanted as it is.

### Handed over again

After **Ask for the image again** the sensor's software may hand over several images, and it knows no patients. As in the Windows app none is placed by itself, and nothing is exposed meanwhile:

- The page of the series shows one after the other, large, with the question: "Place it in slot 7 only if it is Ines Demo's image". **Place it** rests until the image shows and two seconds longer, so that nobody presses by habit. It needs Image Create.
- It goes into the slot that it was asked for. If that has an image by now, as one with rows missing, it goes beside the mount. A single image goes into the series' category.
- **Leave it under Unassigned Captures**, or **Go on**, leaves it there, where nobody is suggested as its patient. So does the end of the series.
- A slot that was filled this way isn't exposed again.
- The web server takes that word only from the session whose series it is, and only until it begins another one.

## What the person sees

**In the page**, which is where one works: the mount with the target slot marked, the state in words, the last image large, **Retake**, **Skip**, **End**.

**In the helper's window**, small, above other windows, only during a series: state, name, slot, the last image. It is there because the sensor's own software
may cover the browser, and because the page may be cut off. It never takes the keyboard, and it never lies over the source's own window, where the reason for
a fault may stand. Its buttons are the page's (**End**, **Try again**, **Ask for the image again**, **Go on without it**), for the time when the page is cut
off.

**In the tray:** a sign for connected, not connected, images waiting. A click shows the version, the web server's address, the pairing code and the last lines of the
log.

| State | Words |
|---|---|
| Opening | "Starting the sensor's software" |
| Ready | "The sensor's software is open, waiting for the exposure. Slot 3 of 18". Only if the source reported it: "The sensor is ready" |
| Ready for an extra | Marked "Still ready": "Each slot is taken. The sensor is ready for Extra 1". Without the source's own report: marked "Still waiting for X-rays", "The sensor's software is open and waits for the exposure of Extra 1" |
| Receiving | "Receiving the image" |
| Stored, not filed yet | "Saved on this computer. Filing" |
| Filed | "Slot 3 is filed", with a sound |
| Ended without an image | "**Do not expose again** until you have looked at it. The sensor's software ended without an image: *reason*" |
| Held | "**Do not expose.** The sensor's software may still hold an image for slot 7". If the source can hand it over again: **Ask for the image again**, then **Go on without it**. If not: "Look for it in the sensor's own software on this computer. If it is there, save it there and import it here", with **Import** and **Go on without it**, neither of them filled, so that nobody goes on by habit |
| Not stored | "**Do not expose.** The image couldn't be saved", **Try again**. **Give it up** stands only in the helper's own window, as the image is then gone; the page says so |
| The sensor's software doesn't answer | "**Do not expose.** The sensor's software doesn't answer", said again every 30 seconds, and **End it; an image it holds may be lost** |
| An image came after a stop, or one more than asked for | "An image for slot 3 waits", at once and on the slot itself: it isn't in the slot, and the slot isn't empty either |
| Rows are missing, or the image came over the pipe damaged | It is filed [in its slot](#an-incomplete-image), with another sound, and the series goes on. Beside what the sensor does: "**Do not expose slot 3 again before the dentist has looked at it.** The image is incomplete: 210 rows are missing" |
| The same, and the sensor's software may still hold the whole image | "**Do not expose.** The image is incomplete, and the sensor's software may still hold the whole one", with **Ask for the image again** if it can hand it over, and **Go on** |
| The sensor is unplugged or offline while it is waited for, if the source reports it | "The sensor isn't there", until the source says anything else: some never say that it is back |
| The sensor handed earlier images over again, after **Ask for the image again** | "**Do not expose again yet.** The sensor's software has handed earlier images over again", each to be [placed or left](#handed-over-again), with the way to the unassigned ones and **Go on without it** |
| No connection, in the page | "No connection", and what was heard last as the past, never as "ready". A "do not expose" stays. Nothing can be pressed until the helper has said anew how things stand |
| Stopping | "Waiting for the sensor's software to finish. The sensor isn't ready now" |
| The series is over, for whatever reason | "The series is over. The sensor isn't ready any more" |
| Each slot is taken, with a helper from before | "Each slot that was asked for is taken. The sensor isn't ready any more", and that this helper is an older one |

**The most important words are "do not expose again".** Each failure after an exposure begins with them, as the first thing people do is to repeat it.

## Talking to the sensor

Only through **TWAIN**, the usual interface between programs and image sources, and the maker's own driver for it. The
[specification](https://twain.org/specification/) is public. The Windows app has code for this, and what it knows is taken over, as rules and as code translated to Rust
([NOTICE](../NOTICE) then names it).

**How sure the rules are.** Most come from the specification, from what sources promise in writing, and from tests with a made-up TWAIN manager and source.
With something real there are only the 64-bit manager itself and a passed test image of one sensor; none through a 32-bit driver. So piece 8 is the first real
proof of most of them, above all of stops, refusals and 32 bit.

**Opening**

| Rule | Why |
|---|---|
| Structures are packed to 2 bytes in both bitnesses, Windows' own message isn't. A table of sizes and offsets is a test, and so are the constants against the public header | A wrong size or flag fails in ways that no made-up manager shows |
| The manager's memory functions are used only if all four are there, else Windows' | Memory given back to the wrong owner crashes long series |
| The manager is loaded by its full path from the system's folder. 64 bit: only `TWAINDSM.dll`; 32 bit: that, then Windows' old `twain_32.dll` | Security. The setup never puts an older one over a newer, nor removes a shared one |
| Sources are never listed while one is open or closing | Listing loads and asks every driver, without any lock |
| A source is found by its whole name | "Sensor" must not open "Sensor Pro" |
| With the choice is kept which manager it came from; at each open the 64-bit one is looked at first. If the maker brings a 64-bit driver, the test image is due again | |
| Name, version and version's text are read at every open and compared with the test image's | Nobody is told when a driver is changed |
| A second open waits until the first close is through. An "open" that is done only after End is closed again | Else the sensor stays taken |
| One named lock for each Windows session and source is taken before opening. The Windows app is to take the same one | A source may open twice and fail only at the exposure |
| "Not connected" is said only if the source said so; else its own reason | Many always say that they are |

**Asking and enabling**

| Rule | Why |
|---|---|
| One thread of its own with a window and a message loop for the source | Sources expect to live in a program with windows |
| The source stays open from slot to slot, and is enabled for **one** image each time | The slot is then certain for each image |
| It is asked for one image, and not believed: the second and later ones of a take are extras for the unassigned ones, never for the next slot | A setting of its own may overrule the wish |
| More than 8 bits only if the picture is gray, memory transfer was accepted and the depth stands in the source's list: 16, else 14, else 8 | Over the other way 16 bits mean color |
| Before an 8-bit image after one with more: set 8, set the transfer, read back. Still not 8: don't enable | What was set stays set until the source is closed |
| "Success, but I chose another value" isn't success: read back | |
| `CHECKSTATUS` from the enable is a yes | It shows its window although told not to |
| The source's own window is shown, unless it can truly do without and still shows its faults | It may be the only place where a fault is shown |
| The helper lets the sensor part come to the front, at each enable | Windows' rule for the foreground |
| Every message goes to the source before it is dispatched, and what it didn't take is dispatched. Before the message of another window, the source is asked with an empty one | A source reports "image ready" on whatever message comes next, and may swallow somebody else's |
| 50 answers in a row of "not open": the source is gone. "Image ready" with nothing there: passed over | |
| Never force a pixel type, never turn, invert or scale | The image must stay what it was |

**Stopping**

| Rule | Why |
|---|---|
| A stop while the enable is being prepared: don't enable at all | |
| Before a stop, ask once more whether an image is ready. Finish the running transfer; take every image that is still offered (500 at most); only then disable | A stop in the wrong order throws images away |
| If the source has reported an exposure whose image isn't there yet, a stop waits for it, up to 30 seconds, before the source is disabled; so does the end of a take whose first image is here. Not if the source itself wants to close, as then nothing more comes. An exposure without its image: "may still hold an image" | A disable while the sensor is still being read throws the image away |
| **After a refusal to be disabled** that means "I am finishing" (codes set for the device, or any while "safe" is on): keep the loop going, up to 30 seconds. An image: take it, then disable. "Wants to close": read the reason, disable. Nothing: disable again; refused again, up to 30 seconds more, a last try, and then it counts as disabled and "may still hold an image" | It refuses until it has sent its sign. Asking in a loop doesn't help |
| After any other refusal it counts as disabled | It won't ever send a sign |
| After "the source wants to close", first read its reason, then disable it. The reason "success" is a person who closed the window: no alarm | Afterwards the reason is gone |
| Windows' "quit" during a stop: remember it, finish, send it again | |
| An image that arrives after a stop is stored and goes to the unassigned ones, never into a slot by itself, and the page says at once "An image for slot 3 waits" | Somebody must look; and a slot that looks empty is exposed again |

**The image**

| Rule | Why |
|---|---|
| The description of **each** image is read, and the image is taken as it says | One image of a series may be different |
| More than 8 bits, and packed, compressed or with several samples in a point: end the transfer, say that it can't be read, take 8 bits from then on. Never guess | |
| Each piece is checked against the memory it is written to; rows may be padded, pieces may be tiles. Width, height and bytes have limits before memory is taken | What a source says about a size isn't proof |
| **Rows are counted.** An image is complete only if as many came as were announced, before it or, if the source didn't know then, after its last piece. Each piece is checked by its own length, also a short last one. If some are missing in the middle, their place stays, filled with 0, and the gap is said: closed up, the picture below would be moved. Anything else is incomplete: it is kept, and [named so](#an-incomplete-image) wherever it goes | Filled up with black it would look like a good one |
| A native image lies from the bottom up, with a table of grays. The sensor part turns its rows to run from the top, takes a table from white to black as "the highest is black", and looks any other table up. So "as the source gave it" holds for a native image after that, and for memory transfer as it is | Everybody behind it then knows one layout |
| Before a handle is read, Windows is asked how much of it is readable | The manager's memory doesn't tell |
| The extra information and the picture for display are read before "got it". If that picture is unusable, the X-ray is kept without it | Afterwards it is gone |
| A failed transfer is ended like a good one, what else is offered is still taken, and the next slot doesn't begin | |
| The reason is asked after each failed call, at once | Asking clears it |

**Ask for the image again** isn't TWAIN. Some sources have a capability of their own for it; its number is a setting of the device, and without it there is no
such button. It is set right before one enable and taken back right after, as the next enable would otherwise take no X-ray. Several images may come, also of
an earlier patient: a source knows no patients. Each is shown with its time and goes into a place only by a person's click.

Numbers that are special to one maker are settings of the device, never in the code: the program stays neutral. The sensor's calibration is its maker's and is
never touched or copied. The maker's software can change the picture (enhancement, turning, brightness). The test image is taken with these neutral, and
turning stays off, as the mount turns.

**What a source can't be trusted with** is assumed for each: it may never answer, answer twice, send more images than asked for, or crash. Each of these is a test with the
stand-in sensor.

## Drivers of 32 bit

Many sensor drivers exist only for 32 bit, and a 64-bit program can't load them. The sensor part is therefore built twice from the same source, as a 64-bit
and a 32-bit program. In the list of sensors those of the 64-bit TWAIN manager come first, then those only the 32-bit one knows, marked "(32-bit)". The helper
starts the part that fits. It ends with the helper, however the helper ends. Programs that the **driver** starts aren't ended with it: we end only what we
started. Then the maker's software may still hold the sensor; if the next open fails, the words are "Close the sensor's software". If the part crashes, no
window of Windows says so, as a dead program with a window looks alive.

## The pipe to the sensor part

Each sensor part speaks with the helper over one pipe with a random name, for this user only; each end checks the other's process number. Never over the
standard output, as a driver may print there. Either side may speak at any time. The messages are in
[`crates/helper-protocol`](../crates/helper-protocol/src/pipe.rs), with their limits and who may say what when.

| The helper says | |
|---|---|
| `list` | Which sources are there? Only while none is open |
| `open` | This one, by its whole name, with the device's settings. Once in the part's life |
| `take` | Enable it for one image, with so many bits; or hand over the last ones again |
| `stored` | This image is on the disk. Only now does the driver hear "got it" |
| `not_stored` | It isn't. The part keeps the image and the transfer open, until `stored` comes after all, or `not_stored` says that a person gave it up |
| `stop` | End the take in the right order |
| `close` | Close the source and end the program |

| The sensor part says | |
|---|---|
| `hello` | First: version of the pipe, process number, bitness, the TWAIN manager's file and version |
| `sources`, `opened` | The answers, or why not |
| `state` | Enabling, ready, sensor ready, sensor away (unplugged or offline, if the source reports it), exposed, receiving, stopping, finishing |
| `image`, `data` | An image: its head with size, depth, rows that came, gaps and SHA-256, then its bytes in pieces. What it came for: asked for, extra, late, or handed over again |
| `ended` | **Exactly one for each `take`**: why, what the source said, how many images, whether it may hold one |
| `beat` | Every second, from the pipe's own thread: for how long the driver's thread hasn't taken an empty message; for the log, in which call it is, and since when |
| `log` | One line, numbers and codes only |

If the pipe breaks or the part dies, the helper makes the `ended` itself: "the source is gone, it may hold an image". An image of which only a part came over
is kept with the rows that came, as incomplete. So is one that came whole but whose SHA-256 isn't right. A part whose pipe broke during a take gets 90 seconds
to end by itself, as it may still be finishing with the sensor; then it is ended. The words are "The sensor's software may hold an image. Look there", never that
the image is safe there.

What a part says of itself is compared with what it should be: the pipe's version, its process, 32 or 64 bit, and the source's whole name. If one is wrong, it
is ended before anything is enabled.

**When the sensor's software doesn't answer.** A source that waits for an exposure is silent, and that may be for many minutes; some do it inside the call that
enables them. So the time in a call says nothing. It counts as not answering after 30 seconds without a beat, or after 30 seconds in which the driver's thread
didn't take an empty message. While it is opened that doesn't count, as the manager loads every driver; opening has its own limit. Nor while an image waits for
`stored`. A driver that waits for ever and still takes messages isn't noticed.

**When a part is ended by force.** By itself the helper does it only while nothing is enabled. **From the enable on it never does so.** It says "The sensor's
software doesn't answer. Do not expose", and a person decides.

| Waiting for | At first | Then |
|---|---|---|
| `hello` | 30 s | End the part |
| `sources` | 60 s | The same; the other bitness's list is still shown |
| `opened` | 105 s | The same |
| "ready" after `take` | 60 s | Say that it takes long |
| The exposure | none | |
| The next `data` | 30 s | Say that the image isn't coming, and "do not expose"; a person decides |
| `stored` | 10 s | The part keeps the image and the transfer open |
| `ended` after `stop` | 90 s | A person decides |
| The end after `close` | 10 s | End the part, and say that the sensor's own software should be closed if the sensor stays taken |

These times are settings.

## Install, set up, update

**Install.** One setup file, signed, once per computer, by an administrator; for many computers silently, with the web server's address as a parameter. It
brings the TWAIN manager (TWAINDSM, by the TWAIN Working Group) for 64 and 32 bit if it is missing. The sensor's driver comes from its maker and is installed
first. No maker's software is in this repository or in the setup.

**Set up**, in the web app, at the computer: **Setup > This computer > Sensor**

1. Choose the sensor from the list the helper gives, and which device of the practice's list (`listImagingDevices`) it is.
2. **Test image:** one exposure of a test object, without a patient. It shows size, depth, and whether the picture is complete, which end of the values is
   black, and, by a lead mark, left and right. Byte order can be told from it too: TWAIN leaves it open. The result is kept with the API (`saveCaptureChecks`).
   **Of an image with missing rows nothing is kept**, as it says nothing about the sensor: "The test image is incomplete. Check the sensor and its cable, then
   take the test image again." So it is in the Windows app since version 1.0.4. The page sees to it, as the record says
   nothing of rows.
3. Only then can X-rays be taken with it. It holds for this source, its version and its settings, at this
   depth; after a change the test is asked for again.

### The settings of a sensor

They are the practice's, kept with the API, the same for every computer (`getImagingDeviceSettings`). The web server compares them before each start, and
refuses with a reason before anybody is exposed. The code: [`helper_device.rs`](../crates/web-server/src/helper_device.rs).

| | |
|---|---|
| The settings aren't shared by all computers (`Stored` isn't 1) | No start. In the Windows app each computer then has its own file, and neither the helper nor the web server sees it |
| A row can't be read as a setting | No start. None of the others is used either |
| Their hash isn't the one that was saved last, or none was | No start: they were changed by something else than Setup |
| Something is set in the sensor's own software (`Source.…`, or a key that each computer sets for itself) | No start, until the pipe can carry it: [below](#the-settings-of-a-sensor) |
| The values are to be turned round, and no test image has shown that they come out right | No start, except for a test image: no file is made of such samples |
| The last test image is for this source, these settings and this depth, and was found good | That depth; 14 if 16 was asked for and the driver gave 14. If the driver's version is another when it is opened, 8, and the test is due again |
| Else | 8 bits |

Some settings of the Windows app aren't among the shared ones yet: the numbers of "disabling is safe", "hand over the last images again" and "don't come to the
front", and the codes of a source that is still finishing. They become shared in a later version. Until then the helper never disables by itself, and **Ask for the
image again** isn't offered.

**What is set in the sensor's own software** (the pipe and the sensor part carry it; the web server's side follows, and until then such a sensor doesn't start). Some sources take their own settings as one text, through a capability whose number is a
setting of the device. They change the image, or how the sensor notices an exposure.

| | |
|---|---|
| What goes over the pipe | With `open`: the number of that capability, and the settings as a list of name and value, in the order of their names without regard to case |
| Name | `Section.Key`: two parts of letters and digits, each beginning with a letter, at most 32 characters. Unlike each other, also without regard to case |
| Value | Text as it was saved: no control character, no `;` and no `=`, not empty. Its meaning only the source knows, so nobody here judges or changes it |
| Together | At most 200, and at most 1,025 bytes of UTF-8 as `Section.Key=value;Section.Key=value`, which is what the source takes |
| Who checks | The web server: that they are the ones that were saved (their hash), and their form. The protocol: form and limits again, at both ends, and a message that breaks them is refused whole. The sensor part: that the source has the capability and took the text |
| When | Once, when the source is open and before anything is enabled. It keeps them until it is closed. What it then says is in effect goes into the log by its names, without values |
| If the number is missing, or the source doesn't take them | `opened` says no, with a reason of its own (`settings_refused`), the page shows `SettingsRefused`, and **nothing is enabled**. An image with settings nobody checked costs the patient an exposure |
| A test image | Was taken with them, as they are in the device's hash |
| Keys that each computer sets for itself (`PerComputerKeys`) | No start, as now. Their values belong to one computer and its wiring. They need a home with the API, by computer, before the helper can have them ([still to be decided](#to-be-decided-or-found-out)) |

**Update**

1. Each release of the web server contains the helper that goes with it. The updater asks the practice's web server once a day. Nothing is fetched from anywhere else.
2. A package is installed only if it is signed with the project's release key, whose public half is in the helper, **and** with the publisher's signature that
   Windows checks, **and** is newer than what is there. So a web server that was taken over can't give out another program, nor an old one with a known fault.
3. Never during a series. Images that wait stay where they are.
4. If the new version can't connect within 5 minutes, the old one is put back and the page Shared devices says so.

A practice that distributes programs its own way turns the updater off.

## What it logs

To a file on the computer, 30 days, and the last errors to the web server.

| Logged | Not logged |
|---|---|
| Start, stop, version, connection, pairing | Patient's name, number, birth date |
| The series by its own number, each state with its time | Mount, teeth |
| Device, driver and its version, size and depth of an image | The image |
| Each answer of the TWAIN manager that wasn't "yes" | Who is signed in |

Which patient a series belonged to stands in the practice's audit trail: who took which image, and, through `logCaptureEvent`, each event that may stand for
an exposure without an image: the source ended without one, a broken transfer, a stop while an image may have been under way. These lines are written by the
web server in the person's name.

## When something fails

| What | What happens | Is an image lost? |
|---|---|---|
| **The sensor's cable is pulled**, before the exposure | Many sources always say "connected" and show the fault only in their own window. "Not connected" if the source says so, else its own reason. Try again | No |
| The same, while the image is read out | [Held](#taking-x-rays): "Do not expose"; where the source can do it, **Ask for the image again** | Possible: it never left the sensor. It is logged |
| **The driver crashes or hangs** | Before the enable the sensor part is [ended by itself](#the-pipe-to-the-sensor-part), after it only by a person's click. The helper and its store go on. Was it enabled, the series is [held](#taking-x-rays) | Possible: what the driver hadn't handed over. It is logged |
| **Power goes off** | What was stored is there at the next start. A half-written file is set aside and logged | The one under way |
| The helper is ended or crashes | It starts again at the next sign-in to Windows, or by a click in the Start menu; the page says "The helper isn't running" with the steps. The record it wrote before the enable tells it that an exposure may have been under way: a note for the audit trail, and "do not expose again" for that slot. It makes the note also if an image of that take is there, as a second one may have been on its way | Possible, from the exposure until "stored". What was stored is there |
| **The web server or the network is away** | The running series goes on, images are stored. Nothing new starts | No |
| The API is away | The same: the web server answers `not_filed`, the helper keeps the image | No |
| The answer "filed" is lost | The image is sent again with the same key; the API answers with the document that is there | No, and not twice |
| **The wrong patient was chosen** | Seen before the exposure: End, choose again. Seen after: move the images on the Imaging page, or with Retake they are at the side of the mount. Names stand on the start button, in the page and in the helper's window | No |
| The person turns to another patient in the browser while the sensor is ready | The page asks; after 30 seconds the series ends, as [the table](#taking-x-rays) says. A late image goes to the unassigned ones | Not by the helper: it disables only a source that says it is safe |
| **Two computers, the same patient and mount** | Both may work. Each image is filed or refused by the API for its slot (`slot_taken`), never written over another | No |
| Two browsers on one computer | The second is told that a series is running, and for how long. Not for whom, if it may not see that | No |
| The Windows app uses the same sensor | "The sensor is in use by another program on this computer", if the source says so or the Windows app holds the lock; some sources fail only at the exposure, with their own reason | No |
| The person is signed out in the middle | The series ends, as [the table](#taking-x-rays) says; what was taken before is filed or waits | Not by the helper, as above |
| Disk full | No series starts. During a series "Do not expose": the image stays in memory and the transfer open until there is room and a person presses **Try again**; while the web server is there, it can be given over from memory | Only if a person gives it up, or the computer goes off |
| The computer's clock is wrong | The time of an image is corrected by the difference to the web server, if that is known; else it is marked | No |
| Helper too old for the web server | No new series; images are still given over | No |
| The computer breaks for good | What wasn't filed is gone with its disk. So the warning about waiting images matters | Yes, those |

## Threats

| Threat | What stands against it |
|---|---|
| A website in the browser wants to use the sensor | There is no door on the computer. The helper listens only to its web server |
| Somebody at another computer starts a series here | `start` comes only from a browser with this helper's mark. The list of who may take X-rays is the API's |
| Somebody pretends to be a helper, to get names or to send false images | It needs the key in Windows' store. Without pairing by a person with the Setup permission there is no helper. A helper gets a name only with `start`, and can give images only for a series that the server began, or for the unassigned ones, where a person looks |
| Somebody pretends to be the web server | Its certificate must be one that Windows trusts, and the helper's signature is good only for that certificate |
| The code is guessed or read over a shoulder | 5 minutes, 5 tries, one use, and the Setup permission |
| A foreign program is given out as an update | Two signatures, and never an older version |
| The web server is taken over | It can start series in the helper's window, visible to all, and sees images that pass. It can't bring a program onto the computer, and there is no message that reads a file or starts anything |
| The store is copied or the disk is stolen | Locked with the computer's key |
| Another program or user of this computer opens the store | The computer's key opens it for every program that can read the files. So the folder's list of who may is what protects it: Windows itself, administrators, and the person the helper runs for. The setup sets it; the helper looks at each start, and says so if it is wider |
| A bad program runs on the computer as the signed-in person | It can do what that person can. The helper adds no right to it: it has no password and no token of the API |
| An image that is made to break the program that reads it | Sizes are checked before memory is taken; the image comes from the sensor part, which is apart; the web server reads images in Rust |
| A computer that is given away | **Remove** in the list of helpers; the setup's removal asks about images that wait and deletes the key |

## In which order it is built

| | Piece | Tested | Where |
|---|---|---|---|
| 1 | Protocol: messages, versions, what comes twice or too late | Every message there and back; broken and foreign ones refused | Linux |
| 2 | States of a series and of an image, without any clock or network inside | Each line of [When something fails](#when-something-fails) is a test; long random orders of events never lose an image | Linux |
| 3 | The locked store | Stopped at each step of writing; wrong key; full disk | Linux, with a stand-in for Windows' key; then Windows |
| 4 | Pairing and connection; the meeting point in the web server, only in test builds; the file it makes from the samples | Wrong code, replayed answer, another server, silence; the same samples give the same bytes | Linux |
| 5 | The stand-in sensor part: speaks the [pipe](#the-pipe-to-the-sensor-part), behaves well, or in every bad way that is known | The whole way from `start` to `filed`, in long random orders of faults, clicks and power cuts. At the end each exposure is filed, among the unassigned, or known as lost. It is in test builds only (`stand-in`), never in a helper that is given out | Linux, and against the API's trial server |
| 6 | The sensor part with TWAIN, 64 and 32 bit | With a made-up TWAIN manager and source that have every bad habit above, one switch for each (on Linux too), translated from the Windows app's tests; then with the TWAIN Working Group's [sample source](https://github.com/twain/twain-samples), which is free software (modified BSD) and has setups for both | Linux, then GitHub's Windows computers |
| 7 | Window, tray, setup, update; who may read the store's folder, set by the setup and looked at by each start | On clean Windows computers; also with a folder that is open to all | GitHub's Windows computers |
| 8 | **One real sensor**, with a test object | By the owner's word and hand. Never by us | A practice |

Pieces 1 to 5 need neither Windows nor a sensor. **Pieces 1 to 6 answer spike 4**, and with piece 8 it is done ([obstacles.md](obstacles.md#spikes)). If piece
6 isn't solid, the Windows app's capture code is taken as a program of its own in the place of the sensor part. It then has to learn the pipe and brings the
.NET runtime: work of its own, not a switch.

The sample source's setups are downloaded by the test run, checked against a known SHA-256, and are never part of this repository or a release.

**Before it is used on a patient:** pieces 1 to 8, and a series taken in both apps and compared point by point.

## To be decided or found out

| | Question | Until then |
|---|---|---|
| 1 | Which publisher's signature is used for the helper? The Windows app has a way to sign; whether it can be used here is not checked | Test builds are unsigned and say so |
| 2 | Can the sample source be installed and driven without a person on GitHub's computers? Its setups are ordinary Windows packages, so it should; not tried | The made-up manager and source are needed in any case: the sample source is a scanner that behaves. It comes on top |
| 3 | How long does a source need from slot to slot? | Measured in piece 8. Over 5 seconds, a source that can stay ready is kept ready, if it took that through a capability of its own. The pipe gets a message for it then |
| 4 | Is the window's preview enough to judge an image while the connection is away? | The page's image is the one to read from; the preview is only "it has arrived" |
| 5 | Where are the settings kept that one computer alone has for its sensor? | No start with such a sensor ([why](#the-settings-of-a-sensor)) |
| 6 | Does a sensor report each exposure exactly once? Only a try with a real one shows it | One that reports twice is waited for, 30 seconds each time, and then "may still hold an image" is said without need. Nothing is lost by it |

## Related

[design.md](design.md) · [decisions.md](decisions.md#the-helper) · [plan.md](plan.md#phase-4-images-and-the-helper) · [obstacles.md](obstacles.md)
