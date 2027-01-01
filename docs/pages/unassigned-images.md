# Unassigned captures (`unassigned-images`)

**Address** `/images/unassigned` · **size** S · the window Unassigned Captures (`FrmCaptureQuarantine`).

**Status.** 2027-01-01. Built (`web/src/modules/imaging/captures`), against made-up answers. Not tried with a real helper, a real sensor or the API's trial server.

X-rays that a [helper](../helper.md#images-that-couldnt-be-filed) has taken and that are in no chart yet. They are kept on the computer where they were taken until somebody has decided about them. The
list is that of all computers whose helper is connected; the Windows app has one for each computer.

An image that is lost is a second exposure for a patient. So nothing is decided before the picture is there, and nothing goes by one click but what puts it into the chart it was taken for.

## What it shows

| | |
|---|---|
| The list, the oldest first | Picture; patient and birth date; when, and for which slot; who took it and at which computer; why it waits. Marked: more than 7 days old, incomplete, perhaps incomplete |
| Computers that aren't connected | Named above the list: what they keep doesn't show |
| **All computers** | Only the images of one |
| The image that is chosen | Large, with name, birth date, age, number and a status that isn't Patient; time and computer, by whom, where it would go, why it waits, provider |
| A time that isn't sure | "By that computer's own clock, which may be wrong" |
| Handed over again by the sensor | "Nobody knows whose it is". No name stands there, not even that of the series, as it may be the patient's before |

At first the oldest is chosen. After a decision none is, so that the next click never meets another image.

## What one does

| One does | Permission | It asks or says | Sent with |
|---|---|---|---|
| Open the page | Image Create, Image Edit or Image Delete | Without any of them nothing is asked for | `GET /app/captures`, again every 15 seconds |
| Look at an image | | The picture comes from the helper each time and is in the page's memory only. It can't be dragged out of the browser as a file. Those of the list come one after the other, the chosen one at once | `GET /app/captures/{Image}/Small` |
| **Assign to** the patient it was taken for | Image Create | One click. Beside it stands where it goes: into its slot, beside the mount, or as a single image, and why not into its slot. A single image needs a category | `GET .../Plan`, `POST .../Assign` with the place that was shown |
| **Reassign...** | Image Edit, by date | A panel with the image. Nobody is filled in: one finds the patient, sees both with their birth dates, chooses category and provider, and types a reason of 1,000 letters at most | `POST .../Reassign` |
| **Discard...** | Image Delete, by date | A panel with the image, and that this is the only copy. A reason of 600 letters at most | `POST .../Discard` |

Rows of an image are missing, or nobody knows: it says so, and the image is filed only after **It is wanted as it is**.

## When something goes wrong

**One image, one decision.** While one is under way no other is sent, for no image. It goes on when one leaves the page.

| What | What the page does |
|---|---|
| The place has changed (`plan_changed`) | Shows the new one. Nothing was filed; the next click is for that place |
| No answer, or one of 500 and more | Nobody knows whether it was done. As long as the image is in the list, only the same can be sent again, which is done once. Assign stays the same for another place, as the image itself may have taken the slot |
| It was filed all the same, and waits on | "It is in the chart already. Assign makes no second one, and it waits no more." An image in its own slot isn't taken for another one there |
| The same, and the image is no longer in the list | Says so above the list, with the way to the patient's images, until somebody closes it |
| `filed_elsewhere` | Says in whose chart it is, with the way there |
| The patient was merged into another | It is filed for the one who was kept, and the page names that one |
| `no_capture` | It doesn't wait any more, somebody else has it just now, or its computer isn't connected |
| The picture can't be read | Says why, with **Retry**. Nothing can be decided meanwhile |
| `no_file` | No file can be made of it, and why. It waits on |
| The list can't be read again | What was read stays, and the page says that it may be old |
| `GET /app/captures` answers 404 | The web server was built without the helper: "No sensor computers are set up here". No fault |

No name stands in the address, in the title or in the browser's storage.

## Left out

- **Recent captures** of the Windows app, the recovery copies of images that were filed: a helper keeps none once an image is filed.
- **Its own folders:** what was discarded or filed isn't kept on the computer. The reason of a discarded image stands in the audit trail.
- **How many wait**, at the sign-in page and for the office manager after 7 days ([helper.md](../helper.md#images-that-couldnt-be-filed)): needs a number that the web server gives without the list.
- **The category of a single image's series:** the list doesn't have it, so one chooses it.
