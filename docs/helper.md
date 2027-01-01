# The helper

**What this is.** The design of the small Windows program that stands beside an X-ray sensor, so that X-rays can be taken from the web app. What it does and
doesn't, how it is paired and connected, how no image gets lost, what happens when something fails, and in which order it is built.

**Status.** 2026-12-31, designed, not built. The owner: *"Yes, build the small helper program for windows."* Why a helper at all, and against what it was
weighed: [decisions.md](decisions.md#the-helper).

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
11. [Install, set up, update](#install-set-up-update)
12. [What it logs](#what-it-logs)
13. [When something fails](#when-something-fails)
14. [Threats](#threats)
15. [In which order it is built](#in-which-order-it-is-built)
16. [To be decided or found out](#to-be-decided-or-found-out)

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
| **Sensor part** | A program of its own, started for a series and ended after it | A driver that crashes or hangs takes only this part with it. It has no network and is told no patient, only "take one" |
| **Updater** | A task of Windows with administrator's rights, once a day | The helper itself needs none |

Code: `crates/helper-protocol` (the messages, used by server and helper), `crates/helper` (all three parts). Everything but the sensor part, the key store and the
window also runs on Linux, so it can be tested there.

## Pairing

**Once per browser and computer.** It answers two questions: which helper is this, and which browser is beside it.

1. The helper is installed with the web server's address. It makes a key pair in Windows' key store: in the computer's security chip (TPM) where there is one,
   and never exportable. It sends the public key to the web server.
2. The helper's window shows a code of eight letters and digits. It is good for 5 minutes, for one use, and for 5 tries.
3. Somebody with the Setup permission opens **Setup > This computer** in the browser on the same computer and types the code.
4. The web server keeps: the helper's public key, the computer's name, who paired it and when. The browser gets a mark, a cookie with a random number that
   scripts can't read, which says "this is the browser beside helper 7".

A second browser on that computer, or another Windows user's, does steps 2 to 4 again and gets its own mark. **Setup > Shared devices** lists all helpers, with
when each was last there, and **Remove** ends one at once.

**Why a code and not "the same address in the network"?** Addresses change, and several computers can look like one.

## Connection

- **Outward only.** One HTTPS connection to the one address, upgraded to WebSocket. No port is open on the computer.
- **The web server proves itself** with its certificate, which Windows must trust. There is no "connect anyway".
- **The helper proves itself** by signing what the server sends it: a random number, its own number and the mark of the server's certificate. So a recorded
  answer is useless, and so is one given to another server. Certificates of clients aren't used, because browsers use the same address and would ask people to choose one.
- **Alive:** a sign every 10 seconds each way. After 30 seconds of silence both sides take the other for gone. The helper tries again after 1, 2, 4 and then
  every 30 seconds, a little spread, so that all computers don't come at once.
- **Images** don't go over this connection but as an upload of their own, with their length and SHA-256, so a large one never delays "stop".
- **Versions.** Each side says which versions of the protocol it speaks; the highest common one is used. Without one, no new series is started and the page says
  "The helper on this computer must be updated". **Giving over images it still has works with every version there ever was.**

**The messages**

| From | Message | With |
|---|---|---|
| Server | `start` | A number for the series; the device; the slots in order, or "single images"; what to show: patient's name, birth date, mount; until when it is valid |
| Server | `target` | The next image is for this slot (skip, retake, a slot that was clicked) |
| Server | `stop` | And why: End, signed out, another patient |
| Server | `filed` | This image is filed. Now its copy may be deleted |
| Server | `not_filed` | With the reason. The image stays |
| Helper | `state` | One of the states [below](#taking-x-rays), with the series and the slot |
| Helper | `image` | An image is stored here: its key, series, slot, time, size, depth |
| Helper | `waiting` | At each connection: how many images it holds, and which |
| Both | `hello`, `alive` | |

Every message of a series has a number that only grows. One that comes twice or too late changes nothing.

## Taking X-rays

**Before the first exposure**

1. On the patient's Imaging page: **Take X-rays**, a mount or single images. Needs the permission to create images.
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
  Stored --> Ready: next slot
  Stored --> Stopping: last slot and End
  Ready --> Stopping: stop
  Ready --> Failed: the source ended without an image
  Receiving --> Failed: broken transfer
  Stopping --> Idle: nothing is left in the source
  Failed --> Opening: Try again
  Failed --> Idle: End
```

1. **Ready** is said only when the source is enabled. If the source can report "sensor ready", that is shown; otherwise the words are "Sensor software is open,
   waiting for the exposure", and never "armed". A wrong "ready" can cost the patient an exposure.
2. **Receiving.** The image comes from the driver to the sensor part and over the pipe to the helper.
3. **Stored.** The helper writes it, locked, and makes sure that it is on the disk. Only then does the sensor part tell the driver "got it", and only then does
   the next slot begin.
4. **On its way.** The helper uploads it. The web server gives the file to the API (`uploadDocumentFile`) and files it (`fileCapture`) **in the name of the person who started the
   series**, with the key that was made when the image arrived.
5. **Filed.** The API has answered with the document. The page shows the image in its slot. The helper gets `filed` and deletes its copy.

**What belongs to what is fixed at the start, not at the arrival.** An image goes to the slot that was the target when the sensor was made ready for it. If somebody
clicks another slot meanwhile, that is for the next image, and the page says so: "Next image: 3. Then retake: 2."

**Retake** moves the image to the side of the mount, never into the trash, and makes its slot the target again. **Skip** goes to the next empty slot.

**One series at a time per helper, one helper per series.** The sensor belongs to one patient at a time.

**If the connection goes away in the middle,** the series goes on: the patient sits there with the sensor in the mouth. The helper knows the slots, stores each image
and shows the last one in its own window. It starts no new series. When the connection is back, the images are filed.

**A series ends** with **End**, when the person signs out or is signed out, when the page is closed or turned to another patient for more than 30 seconds, or 30
minutes after the last image. Taking X-rays counts as use, so nobody is signed out between two exposures of a series.

**The file that is made.** An image with more than 8 bits becomes a DICOM file (intraoral X-ray) without name or birth date in it; one with 8 bits becomes a
PNG, without loss. The helper makes it **once** and stores that file, so that each repeated upload has the same bytes. Some sources give an image for display
beside the 16-bit one; then both are kept and filed as a pair. This is what the Windows app does too, so both apps show the same picture.

## The locked store

**Rule: no image is ever only in memory or only on the way.** There is a copy on this disk until the API has said that it is filed.

| | |
|---|---|
| Where | `%ProgramData%\OpenPMS-Dental-Web\Helper\store`, for all Windows users of this computer, as the next person may be another one |
| One file per image | Its name is the image's key, a random number. In it, encrypted: the image, and what it belongs to (patient's number, mount, slot, who took it, when, device). No name |
| Encryption | AES-256-GCM with a key of its own for each image; that key is locked with the computer's key, which Windows keeps (DPAPI) |
| Writing | Into a temporary name, pushed through to the disk, then renamed. A file that was cut off is recognized and never taken for an image |
| Deleting | Only after `filed`, or when somebody [discards](#images-that-couldnt-be-filed) it. Never by age |
| Disk nearly full | Below 2 GB free no series starts |

**What the lock is good for, and what not.** It protects a stolen disk and a folder that was copied away. It doesn't protect against a program that runs on this
computer as a signed-in person: whatever the helper can open, such a program can open too. That is true for everything on that screen.

**Why not delete after the upload?** Because "sent" isn't "filed". Between them lie the web server, the API and its disk. Only the document's number counts.

## Images that couldn't be filed

An image goes into the chart by itself only as long as the person who started the series is signed in at this computer. The API asks for that. Otherwise it waits under
**Unassigned captures**, on the Imaging page and as a count at the sign-in page of that computer.

| Case | What happens |
|---|---|
| Connection away, same person still signed in | Filed by itself when it is back |
| Person signed out, server restarted, helper restarted in the middle | Waits. Somebody with the right opens the list |
| The slot was filled by someone else meanwhile (`slot_taken`) | Waits; offered for the side of the mount |
| The patient was merged into another | Filed for the patient who was kept; the API names that one |
| The patient was deleted, the mount is gone, the category is missing | Waits, with the reason |

**What one can do with it**

| | Needs | How |
|---|---|---|
| **Assign** to the patient it was taken for | Create images | Shows picture, name, birth date, time, who took it; one click. Into its slot if that is still empty, else to the side of the mount |
| **Give to another patient** | Edit images | Nobody is suggested. One searches for the patient, sees both names and birth dates, types a reason. Logged for both patients |
| **Discard** | Delete images | A reason; logged first (`logCaptureDiscarded`), then deleted |

Before it is filed, the web server asks whether it was filed already (`findCaptures`), so an answer that got lost doesn't make two documents. The list shows the
images of all helpers that are connected, and says which computers aren't. After 7 days the count turns into a warning for the office manager.

## What the person sees

**In the page**, which is where one works: the mount with the target slot marked, the state in words, the last image large, **Retake**, **Skip**, **End**.

**In the helper's window**, small, above other windows, only during a series: state, name, slot, the last image. It is there because the sensor's own software may cover the
browser, and because the page may be cut off. It never takes the keyboard.

**In the tray:** a sign for connected, not connected, images waiting. A click shows the version, the web server's address, the pairing code and the last lines of the
log.

| State | Words |
|---|---|
| Opening | "Starting the sensor's software" |
| Ready | "Waiting for the exposure. Slot 3 of 18" |
| Receiving | "Receiving the image" |
| Stored, not filed yet | "Saved on this computer. Filing" |
| Filed | "Slot 3 is filed", with a sound |
| Ended without an image | "The sensor's software ended without an image: *reason*. **Do not expose again** until you have looked at it" |
| Broken transfer | "Image not received. **Do not expose again yet**", and, where the source offers it, **Ask for the image again** |
| Stopping | "Waiting for the sensor's software to finish" |

**The most important words are "do not expose again".** Each failure after an exposure begins with them, as the first thing people do is to repeat it.

## Talking to the sensor

Only through **TWAIN**, the usual interface between programs and image sources, and the maker's own driver for it. The
[specification](https://twain.org/specification/) is public. The Windows app has done this already, and what was learned there is taken over, as rules and, where it fits, as code
translated to Rust ([NOTICE](../NOTICE) then names it):

| Rule | Why |
|---|---|
| One thread of its own with a window and a message loop for the source | Sources expect to live in a program with windows |
| The source stays open from slot to slot, and is enabled for **one** image each time | The slot is then certain for each image |
| Ask for memory transfer first, then for 16 bits, else 14, else 8; take what the image itself says it has | Sources refuse in another order; one image of a series may be different |
| Never force a pixel type, never turn or invert, never scale values | The image must stay what it was |
| Read the extra information of an image before telling the source "got it" | Afterwards it is gone |
| Free memory the way the TWAIN manager asks for | Otherwise long series crash |
| After "the source wants to close", first read its reason, then disable it | Afterwards the reason is gone |
| **Stop in the right order:** finish the running transfer; take every image that is still offered; only then disable | A stop in the wrong order throws images away |
| A source may refuse to be disabled while it finishes. Wait for its sign, 30 seconds at most, then once more | It may still hold an image |
| An image that arrives after a stop is stored and goes to the unassigned ones, never into a slot | Somebody must look |
| Ask the source whether its sensor is connected, but don't rely on a yes | Many always say yes |
| Show the source's own window unless it can truly do without | It may be the only place where a fault is shown |
| Numbers that are special to one maker are settings of the device, never in the code | The program stays neutral |

**What a source can't be trusted with** is assumed for each: it may never answer, answer twice, send more images than asked for, or crash. Each of these is a test with the
stand-in sensor.

## Drivers of 32 bit

Many sensor drivers exist only for 32 bit, and a 64-bit program can't load them. The sensor part is therefore built twice from the same source, as a 64-bit and a 32-bit
program. In the list of sensors those of the 64-bit TWAIN manager come first, then those only the 32-bit one knows, marked "(32-bit)". The helper starts the part that fits. It
ends with the helper, however the helper ends.

Both speak to the helper over a pipe that only these two processes have, with the same few messages: open, take one, stop; ready, image, ended and why.

## Install, set up, update

**Install.** One setup file, signed, once per computer, by an administrator; for many computers silently, with the web server's address as a parameter. It brings the
TWAIN manager (TWAINDSM, by the TWAIN Working Group) for 64 and 32 bit if it is missing. The sensor's driver comes from its maker and is installed first. No maker's software is in
this repository or in the setup.

**Set up**, in the web app, at the computer: **Setup > This computer > Sensor**

1. Choose the sensor from the list the helper gives, and which device of the practice's list (`listImagingDevices`) it is.
2. **Test image:** one exposure of a test object, without a patient. It shows size, depth, and whether the picture is complete. The result is kept with the API (`saveCaptureChecks`).
3. Only then can X-rays be taken with it. After a change of driver or settings the test is asked for again.

**Update**

1. Each release of the web server contains the helper that goes with it. The updater asks the practice's web server once a day. Nothing is fetched from anywhere else.
2. A package is installed only if it is signed with the project's release key, whose public half is in the helper, **and** with the publisher's signature that Windows checks,
   **and** is newer than what is there. So a web server that was taken over can't give out another program, nor an old one with a known fault.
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

Which patient a series belonged to stands in the practice's audit trail: who took which image, and, through `logCaptureEvent`, each event that may stand for an exposure without an
image: the source ended without one, a broken transfer, a stop while an image may have been under way. These lines are written by the web server in the person's name.

## When something fails

| What | What happens | Is an image lost? |
|---|---|---|
| **The sensor's cable is pulled**, before the exposure | The source ends or says nothing; after its time "Sensor not connected". Try again | No |
| The same, while the image is read out | "Image not received. Do not expose again yet"; where the source offers it, it is asked again | Possible: it never left the sensor. It is logged |
| **The driver crashes or hangs** | The sensor part is ended after 60 seconds without a sign; the helper and its store go on; Try again starts a new one | Only what the driver hadn't handed over |
| **Power goes off** | What was stored is there at the next start. A half-written file is set aside and logged | The one under way |
| The helper is ended or crashes | It starts again at the next sign-in to Windows, or by a click in the Start menu; the page says "The helper isn't running" with the steps | No |
| **The web server or the network is away** | The running series goes on, images are stored. Nothing new starts | No |
| The API is away | The same: the web server answers `not_filed`, the helper keeps the image | No |
| The answer "filed" is lost | The image is sent again with the same key; the API answers with the document that is there | No, and not twice |
| **The wrong patient was chosen** | Seen before the exposure: End, choose again. Seen after: move the images on the Imaging page, or with Retake they are at the side of the mount. Names stand on the start button, in the page and in the helper's window | No |
| The person turns to another patient in the browser while the sensor is ready | The page asks; after 30 seconds the series ends. A late image goes to the unassigned ones | No |
| **Two computers, the same patient and mount** | Both may work. Each image is filed or refused by the API for its slot (`slot_taken`), never written over another | No |
| Two browsers on one computer | The second is told that a series is running, and for how long. Not for whom, if it may not see that | No |
| The Windows app uses the same sensor | "The sensor is in use by another program on this computer" | No |
| The person is signed out in the middle | The series ends in the right order; what was taken before is filed or waits | No |
| Disk full | No series starts; during a series "Do not expose again", as the image couldn't be stored | The one under way, if the source doesn't give it again |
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
| A bad program runs on the computer as the signed-in person | It can do what that person can. The helper adds no right to it: it has no password and no token of the API |
| An image that is made to break the program that reads it | Sizes are checked before memory is taken; the image comes from the sensor part, which is apart; the web server reads images in Rust |
| A computer that is given away | **Remove** in the list of helpers; the setup's removal asks about images that wait and deletes the key |

## In which order it is built

| | Piece | Tested | Where |
|---|---|---|---|
| 1 | Protocol: messages, versions, what comes twice or too late | Every message there and back; broken and foreign ones refused | Linux |
| 2 | States of a series and of an image, without any clock or network inside | Each line of [When something fails](#when-something-fails) is a test; long random orders of events never lose an image | Linux |
| 3 | The locked store | Stopped at each step of writing; wrong key; full disk | Linux, with a stand-in for Windows' key; then Windows |
| 4 | Pairing and connection; the meeting point in the web server, only in test builds | Wrong code, replayed answer, another server, silence | Linux |
| 5 | The stand-in sensor: behaves well, or in every bad way that is known | The whole way from `start` to `filed` | Linux, and against the API's trial server |
| 6 | The sensor part with TWAIN, 64 and 32 bit | With the TWAIN Working Group's [sample source](https://github.com/twain/twain-samples), which is free software (modified BSD) and has setups for both | GitHub's Windows computers |
| 7 | Window, tray, setup, update | On clean Windows computers | GitHub's Windows computers |
| 8 | **One real sensor**, with a test object | By the owner's word and hand. Never by us | A practice |

Pieces 1 to 5 need neither Windows nor a sensor. **Pieces 1 to 6 answer spike 4**, and with piece 8 it is done ([obstacles.md](obstacles.md#spikes)). If piece 6 isn't solid, the
Windows app's capture code is taken as a program of its own in the place of the sensor part; nothing else changes.

The sample source's setups are downloaded by the test run, checked against a known SHA-256, and are never part of this repository or a release.

**Before it is used on a patient:** pieces 1 to 8, the questions about medical devices and about patents
([obstacles.md](obstacles.md#18-licenses-and-rules-for-health-software)), and a series taken in both apps and compared point by point.

## To be decided or found out

| | Question | Until then |
|---|---|---|
| 1 | Which publisher's signature is used for the helper? The Windows app has a way to sign; whether it can be used here is not checked | Test builds are unsigned and say so |
| 2 | Can the sample source be installed and driven without a person on GitHub's computers? Its setups are ordinary Windows packages, so it should; not tried | Piece 6 begins with this. Otherwise a TWAIN manager of our own for tests |
| 3 | How long does a source need from slot to slot? | Measured in piece 8. Over 5 seconds, sources that can stay ready are kept ready |
| 4 | Is the window's preview enough to judge an image while the connection is away? | The page's image is the one to read from; the preview is only "it has arrived" |

## Related

[design.md](design.md) · [decisions.md](decisions.md#the-helper) · [plan.md](plan.md#phase-4-images-and-the-helper) · [obstacles.md](obstacles.md)
