# Taking X-rays (`capture`)

**Address** `/patients/{PatNum}/capture` · **size** L · the windows Select Mount and Acquire and X-ray Capture.

**Status.** 2027-01-01. X-rays with a sensor are built (`web/src/modules/imaging/taking`), against made-up answers. Not tried with a real helper, a real sensor or the API's trial server. The camera
has a [page of its own](camera.md).

The sensor belongs to the [helper](../helper.md), a small program on the computer beside it. This page tells the web server what is wanted, and shows what the helper says. What it says about the sensor is
never more than the helper's last word.

## Before the start: Mount / Acquire

| | |
|---|---|
| Mount | The practice's layouts for X-rays, each drawn with its slots, and Single images. Layouts for photos aren't here |
| Go on with a mount that isn't full | Of the patient's five newest mounts those with an empty slot, with their day and how many are taken. One that wasn't made today is asked about |
| `?mount=` in the address | The mount that was open when somebody pressed **Mount / Acquire** in Imaging. It is chosen to begin with and stands first, however old it is. If it is another patient's, is gone, is for photos or has no empty slot, nothing is chosen and a line says why. While a series runs it changes nothing |
| `&slot=` beside it | A retake from the menu of a slot in [Imaging](mount.md). The mount is chosen also when it is full, and a line says which slot. **Start** puts its image beside the mount first (`retakeMountImage`) and begins a series for this slot alone. When the image can't be moved, none begins; when the series can't begin then, the line says that the image lies beside the mount, and the next **Start** moves nothing more. **Cancel** leaves all as it is |
| For whom | Picture, name, birth date, age and number, large, and the name once more on the button |
| Provider | At first who stands for X-rays at this patient |
| Category | Only where the layout has none, and for single images. At first the one for X-rays, if there is only one |
| Device | The sensors of the helper's computer, and those without a computer |
| No helper is paired | How one pairs it. The page looks again every 5 seconds |
| The web server was built without the helper | "No sensor computers are set up here". No fault |

**Start X-rays for ...** makes the mount (`createMountFromDef`, with a key, so that a second press makes no second one), then begins the series with the empty slots (`POST /app/helper/series`). Enter
doesn't press it, as a pedal is a keyboard that sends Enter; the space bar does. When the answer is lost, the page asks the web server which series there is, and sends nothing again.
**An empty mount goes again**, as in the Windows app: one that **Start** made is taken back (`discardMount`) when no series begins with it, or when the series is over and nothing came. It stays when it was there before, when an image waits for a person or the sensor's software may hold one,
and after a reload, as the page then doesn't know who made it. The API refuses when anything lies in it.

**Create Mount only** makes the mount and opens it in Imaging. Permission for all: Image Create.

A series of this patient that is still on is gone on with, also after a reload. One of **another patient** that isn't over: the page names and shows nothing of it. It has the way to that patient's page, and
End.

## While it runs: X-ray Capture

Left the mount with each slot's image or number, for whom, how many are taken, **Skip** and **End**. Right what the sensor does, in words, and below it the last image, large, with **Rotate** and **Retake**.
Single images stand one after the other, and above them which teeth the next one shows.

| One does | What happens |
|---|---|
| A click on an empty slot | It is taken next. Also when its turn has passed |
| A click on a filled slot | Its image shows large. Nothing is ordered by this |
| **Retake** (Image Create and Image Edit) | The image goes out of its slot first and stays beside the mount, called "Retake:" and its slot (`retakeMountImage`); only when that is done the slot is ordered, after the others. **Put the image back** takes the order back: first the helper's word that the slot isn't taken, then the image goes into it again, with its description |
| **Rotate** | The image is turned by 90 degrees |
| **Always rotate this slot** (Setup) | Only after the image was turned, and only if its mount was made from a layout for this series: after a reload the page doesn't know the layout any more. From now on each new image for the slot comes turned like this one, in this mount and in new ones of the layout (`setSlotRotation`), also when the slot is taken again in this series. Images that are there stay as they are |
| **Skip** | The slot is left empty. When all others are taken, the empty ones are offered, and the sensor is ready for an extra meanwhile |
| **Open the mount**, after the end | Opens it in Imaging; with **Adjust** pressed, if the mount has "Adj Mode After Series" and something was taken |
| **End** | Tells the helper once. What the second press means the helper decides, so the button rests a moment after each press and never sends one again by itself |
| Arrow keys | From slot to slot |
| **Teeth of the next image**, only for single images | Chosen before the exposure, by a click or by typing, and until an image begins to come. The image gets them, and they stay for the next one until somebody chooses others |
| Leave the page | It asks. Half a minute after the last page that shows the series is gone, the helper ends it |

An image that comes into the chart is heard as a short sound.

**After the last slot** the sensor stays ready until **End**, for every mount and also for a single slot that is taken again ([helper.md](../helper.md#taking-x-rays)). Each further image is an extra and lies in a row under the mount: "Extra 1", "Extra 2". A click shows it
large; there is no Retake for it. What the sensor does begins with a mark, "Still ready", or "Still waiting for X-rays" where the sensor doesn't report it itself. It stays in sight while another image is looked at, a screen reader reads it with each exposure, and it goes away at the moment in which the
sensor isn't ready any more; then the words say that. A click on an empty slot, or **Retake**, comes before the extra. If an exposure was quicker, its image is the extra, and the page shows both.

**An image that the sensor handed over again** shows above the mount, one after the other, with **Place it in slot 7** and **Leave it under Unassigned Captures** ([helper.md](../helper.md#handed-over-again)). The code: `HandedOver.tsx`.

**The teeth of a single image** are kept by the web server with the series ([web-server.md](../web-server.md#taking-x-rays)): an image gets those that stood there when it came, and is filed with them, so Image Create is
enough. Each choice is told at once, and "Teeth: 14, 15" beside what the sensor does is the web server's word and not the page's. If it couldn't be told, the page says what the next image gets, with **Try again**. What is no tooth gives none. They are still there after a reload, and each
image keeps its own. One that waits for a person gets them too, if it is assigned to this patient before the one who took it signs out.

**An incomplete image** lies in its slot like the others, and the series goes on ([helper.md](../helper.md#an-incomplete-image)). It is heard as two low tones, and its slot says "Incomplete". Under the words about
the sensor stands "Do not expose slot 3 again before the dentist has looked at it", with how many rows are missing, as long as it lies there. If its description
couldn't be made to say "Incomplete image", that stands there too, and where to type it. **Retake** asks first whether the dentist has looked at it.

A slot whose image is on its way, or waits under [Unassigned Captures](unassigned-images.md), isn't empty and can't be taken.

**The words** for each state are those of [helper.md](../helper.md#what-the-person-sees), and stand in `words.ts`. Three rules:

- **Do not expose** stands first wherever an exposure may have been made, in words and not only in color. It doesn't scroll away, and a screen reader says it once and not at each event. Only when the
  sensor's software doesn't answer, it is said again every 30 seconds.
- "Ready" stands there only when the sensor itself says so. All others are "open, waiting for the exposure".
- Where the sensor's software may hold an image, its slot says so until one has come, also after somebody has gone on; and it is asked before it is exposed again. Who has brought the image into the
  slot by another way goes on without a second exposure.

## When the connection breaks

| What | What the page does |
|---|---|
| The stream breaks, or nothing comes for 15 seconds | "No connection", the last word as the past, and that the series goes on in the helper's window. A "do not expose" stays. Nothing can be pressed |
| It is back | "Asking the helper how things stand" until the first state has come. What was said before never counts as now |
| The web server doesn't know the series any more | Do not expose; look at the helper's window and press End there. It isn't tried again |
| The sign-in ends | The stream closes and isn't opened again |
| An order came too late: the helper is at another slot | It says that nothing was changed by it |
| The answer to an order is lost | Nobody knows whether the helper was told. What the helper says counts, and nothing is sent again |

No name stands in the address of a request, in the title or in the browser's storage.

## Left out

- **The camera** has a [place of its own](camera.md). Quick photos and the Video window aren't there yet.
- **An image file into a slot:** the page leads to Imaging and names the slot.
- **Recover recent captures:** a helper keeps no image once it is filed.
- **A second exposure for a filled slot without Retake**, "Request undelivered images again" outside a failure.
