# Before and after, and sharing with the patient

Part of [Imaging](images.md). A new function: the Windows app gets the same, with the same words, in the same version.

**Status.** 2027-01-01. Built, in `web/src/modules/imaging/sharing`, against made-up answers: the ready ones above the images with the one press that shares them, what is to look at, ending it, the page on which one is
changed, sharing any image or mount, and the ways there from the Chart and the schedule. It shows only with a server that lists the feature `ImageShares` at `/imageshares`; with any other nothing of it is there and nothing is asked for. What is missing stands [below](#not-done-not-tried).

## The idea

**Staff take the pictures, and nothing else.** The server finds the earlier picture of the same view, lines the two up, crops them to what both show, and gives them a title and their dates. What is left for a person is whether the
patient sees it: one press.

- **Making one takes no click, sharing one.** Several views of the same two days are shared together.
- **Nothing is touched up.** Moved, turned, made larger or smaller, cropped, and flipped if it was taken in a mirror; never bent, and no colors, brightness or teeth are changed. The page says so beside each.
- **The two images stay as they are.** What is kept is only how each lies in the frame.
- **The patient gets only what somebody has shared**, as a picture that the server draws. It stays as it was shared, whatever becomes of the image, until somebody shows it to them anew.

## What it shows

Above the list and the image, on the page Imaging:

| | |
|---|---|
| **Before and after, ready** | The slider as the patient will see it, the title, both days, the views to choose among, who will see it by name, **Share with ...**, and **Tell the patient by e-mail** where the practice has that switched on and the patient wants it |
| One that was shared | How often it was opened and when last, and **Stop sharing** |
| More of them | A line each, with **Show** |
| **To look at** | What the server isn't sure of, with its reason. It never counts as ready and isn't shared along with others. **Look** opens it |

**The slider.** Two pictures of the same size lie over each other, and the left one is cut at the line. It goes by mouse, by finger, with the arrow keys, `Home` and `End`; a screen reader hears "Before on the left 68 percent, After on the rest". The
labels stand above the picture, so that the line never covers them.

**Look closer** (`?comparison=41` in the address; `?compare=58,61` for two images of one's own choice) takes the place of the list and the image:

| One does | How |
|---|---|
| Crop | Handles at the corners and edges, in any shape or a fixed one. Around the frame more of the pictures shows, darker. With the keyboard: the handle, then the arrow keys |
| Move, zoom, turn one picture against the other, or both under the frame | Drag, wheel, two fingers; arrow keys (`Shift`: ten times as far), `+`, `-`, `[`, `]`; or Zoom, Turn in tenths of a degree, and buttons |
| Flip, Swap | Buttons. Swap is for an imported picture that carries the day of its import |
| **Match points** | Two to four places marked in both pictures, by mouse or keys; the server lays one on the other |
| Line up again | The server's own way, once more |
| **Closer** | A second frame of the server's, only where it has one: the place where the two differ most. That is no finding; somebody decides whether it is the one to show. The first frame always has the whole |
| Look at it | Half and half, on top of each other, or as the patient sees it; with helping lines |
| Go back | `Ctrl+Z`, `Ctrl+Y`; **Reset** to what the server had |
| Title, labels, dates, words for the patient | Fields |

When a picture doesn't fill the frame the page says which.

**Smooth with large photos.** The page moves two pictures of at most 1,600 points that it has asked for once. What is shown as the patient sees it, and what the patient gets, the server draws from the images themselves.

**Any image, X-ray or whole mount**: **Share with patient...** above it, in its menu, and for several that are chosen. A panel shows the very pictures that the patient gets, drawn by the server, who will see them by name, and a
field for words to the patient (500 letters). Then **Share with ...**. Arrows, texts and findings on an image are not in it. Two presses for an image that shows already. PDFs, films and other files can't be shared.

- What is shared has the mark **Shared** in the list and in the strip, or **Seen** once somebody has opened it. The same button then shows since when and how often it was opened, and changes the words or ends it.
- **The image was changed since:** the patient still sees the earlier picture, until somebody presses **Update**.
- **Shared with patient** above the list: everything that the patient sees now, and what was shared earlier, with the reason where it ended by itself: an image was deleted, moved to another patient, or has no slot in its mount any more, as after a retake. It is there once something was shared.

**A single image of a mount:** the menu of its slot has **Share with patient...** too, and the slot then has the mark. An image beside the mount, in no slot, is never for the patient, so there it isn't offered.

**Two images of one's own choice:** choose both in the list, **Before and after**. Two of a mount: the menu of one slot, **Before and after with**, and there the other slot. The same page opens, lined up in the same way, and **Back** leads
to the mount again.

**From elsewhere:** in the Chart the row of a completed procedure says "Before and after, ready", and one press leads there. Its menu says the same, or "to look at" or "shared", or which picture is missing. In the schedule the card of an
appointment says "Before and after: 3 ready", and its panel "3 ready", which leads to the images; only the ready ones count. There is no list to work off, no number in the header and no reminder.

## What it checks, asks and saves

Everything is saved by one operation, all of it or nothing; the API decides.

| One does | Permission | Saved as |
|---|---|---|
| Share | `ImageShare`, "Share Images With Patients" | `Share` of each view, with the version that was seen; from the page on which it was changed with all of it, so that it is one save |
| Share an image or a mount | `ImageShare` | `Share`, with the version that was seen. Another one by now: nothing is shared, the new picture shows, and one decides again |
| Change words, Update | `ImageShare` | `ChangeCaption`, `Redraw` |
| Stop sharing | `ImageShare` or `ImageEdit`, without a limit by date | `Stop` |
| Save without sharing | `ImageCreate` or `ImageShare` | `SaveComparison` |
| Put away | The same | `PutAway`. It isn't made again from the same two pictures |

- **Whose portal it is** stands on the button and above it by name. A child's is seen by those who may act for the child, and the page names them.
- **Nobody can sign in to the portal** when the chart has no e-mail address: the page says so, and it can be shared all the same.
- **A lost answer:** the page closes under the question, and the same save goes once more with its key, as everywhere ([design.md](../design.md)).
- **The practice's images have no place for the patient's copies** (they are in the database, or no folder is set up that the server can use): the buttons stay and say so before anybody presses. The before and afters are made all the same.
- **Somebody else has changed it:** nothing is saved, and the page says so.
- Who comes by a link opens the patient with it, which enters it in the log; from Imaging the patient is open already.

## Not done, not tried

- **Before and after** takes two images of the list or two of one mount, and not one of each.
- Tried against made-up answers only, in one browser. Not with a server, and not with a finger on a real tablet.
- The list of permissions in this page doesn't have `ImageShare` yet, as it is made from the specification.

## The box that is gone

"(L) Show in Patient Portal" of an image category is not offered any more, here and in the Windows app: it showed the patient nothing, and one place only is to decide what a patient sees. The letter stays where it is stored.

## Related

[images.md](images.md) · [viewer.md](viewer.md) · [mount.md](mount.md) · [../ui.md](../ui.md)
