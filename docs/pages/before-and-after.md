# Before and after, and sharing with the patient

Part of [Imaging](images.md). A new function: the Windows app gets the same, with the same words, in the same version.

**Status.** 2027-01-01. Built, in `web/src/modules/imaging/sharing`, against made-up answers: the ready ones above the images with the one press that shares them, what is to look at, ending it, and the page on which one is
changed. It shows only with a server that lists the feature `ImageShares` at `/imageshares`; with any other nothing of it is there and nothing is asked for. What is missing stands [below](#not-done-not-tried).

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
| Look at it | Half and half, on top of each other, or as the patient sees it; with helping lines |
| Go back | `Ctrl+Z`, `Ctrl+Y`; **Reset** to what the server had |
| Title, labels, dates, words for the patient | Fields |

When a picture doesn't fill the frame the page says which.

**Smooth with large photos.** The page moves two pictures of at most 1,600 points that it has asked for once. What is shown as the patient sees it, and what the patient gets, the server draws from the images themselves.

## What it checks, asks and saves

Everything is saved by one operation, all of it or nothing; the API decides.

| One does | Permission | Saved as |
|---|---|---|
| Share | `ImageShare`, "Share Images With Patients" | `Share` of each view, with the version that was seen; from the page on which it was changed with all of it, so that it is one save |
| Stop sharing | `ImageShare` or `ImageEdit`, without a limit by date | `Stop` |
| Save without sharing | `ImageCreate` or `ImageShare` | `SaveComparison` |
| Put away | The same | `PutAway`. It isn't made again from the same two pictures |

- **Whose portal it is** stands on the button and above it by name. A child's is seen by those who may act for the child, and the page names them.
- **Nobody can sign in to the portal** when the chart has no e-mail address: the page says so, and it can be shared all the same.
- **A lost answer:** the page closes under the question, and the same save goes once more with its key, as everywhere ([design.md](../design.md)).
- **Somebody else has changed it:** nothing is saved, and the page says so.
- Who comes by a link opens the patient with it, which enters it in the log; from Imaging the patient is open already.

## Not done, not tried

- Sharing any single image, X-ray or mount, and the mark **Shared** in the list; the button for two chosen images; the mark at a completed procedure in the Chart; the line in the schedule.
- Tried against made-up answers only, in one browser. Not with a server, and not with a finger on a real tablet.
- The list of permissions in this page doesn't have `ImageShare` yet, as it is made from the specification.

## Related

[images.md](images.md) · [viewer.md](viewer.md) · [mount.md](mount.md) · [../ui.md](../ui.md)
