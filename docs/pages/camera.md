# Taking pictures (`camera`)

**Address** `/patients/{PatNum}/camera` · **size** M · new; the Windows app has its own camera window.

**Status.** 2027-01-01. Built (`web/src/modules/imaging/camera`), and walked in Chromium with a film as the camera against the API's trial server 1.0.0 with the real web server: single photos, a mount, a
view taken again, and lost answers, with the rows compared. That server has no `Views` yet, so the earlier picture over the live one was seen with made-up answers only. Not tried with a
[real camera](#to-try-on-real-devices).

The staff take pictures, and the program does the rest. Who wants the same views as last time holds the camera, and presses nothing.

## What one sees

While pictures are taken the camera has the whole window: whose they are, the live picture, and below it the buttons and the views in their order. It goes on by itself to the next view and says at the end
"Done. 3 photos are filed. Nothing else to do."

| One does | What happens |
|---|---|
| Camera > **Same views as last time**, in the head of Imaging | The views that the API names (`Views` in the part `Capture` of `getImagesModule`). Without any, as for Take pictures |
| Camera > **Take pictures** | A first set: the practice's first layout for photos, or front, left, right, upper, lower. Under **What to take** stand all sets that there are |
| Holds the camera | The earlier picture lies over the live one at 35 percent. Words say what to do: closer, further away, move, turn. When both lie on each other and the hand is still, the photo is taken |
| **Take now** | Takes it at once. Without an earlier picture only this does, with a faint outline where one fits |
| **Hide the earlier picture**, and its slider | It goes away or gets weaker. The photo is taken by itself all the same |
| **Again** | The photo is thrown away, and nothing of it was filed. For 2 seconds nothing is taken by itself |
| **Next**, or nothing for 4 seconds | The photo is filed, and the next view comes |
| **Skip**, or a click on a view | Another view. A view that was taken can be [taken once more](#a-view-taken-again) |
| **Close**, or Escape | The end. A photo that is being looked at is filed too |

Permission: Image Create.

## The photo

- **From the camera's sensor** where the browser can (`ImageCapture.takePhoto`), at the largest size that the camera names. Else, or when it doesn't answer within 6 seconds, the largest picture of the
  film. The page asks the browser what it can, and never goes by the name of a device. The size stands below the photo.
- **The picture itself isn't touched.** From a JPEG go only the notes beside it: place, device, a small copy, and what some phones put behind it. The color profile stays. What is no JPEG is packed as one.
- **Upright.** How the camera was held goes along as `DegreesRotated`. A photo in a mirror shows as the earlier one does, and is filed with `IsFlipped`. A record has the flip first and the turn after
  it, so the turn is then the opposite one. A layout that turns or flips what is taken into it does so here too.
- **When it was taken** is the moment of the press by the server's clock, also where it is sent later.

**The comparing** (`near.ts`) runs beside the page on pictures of 128 points and looks at the direction of edges, so that other light matters little. It only says when to take the photo. **It doesn't
know whose mouth it is**: that is why the name stands there. What lines up the pair afterwards is the server.

## Into the chart

A photo is filed when Next is pressed or its 4 seconds are over, also when somebody closes the camera meanwhile. Until then nothing of it is in the chart, so Again needs no right of its own. First the
file goes (`uploadDocumentFile`), then the photo (`fileCapture`, with `ViewOfDocNum`, the earlier picture).
Views that were in a layout go into one new mount of it, made with the first photo; the others are single photos with the view's name.

| What | What the page does |
|---|---|
| No network, a lost answer, a server that is away | Sends the same with the same keys until an answer comes, and says so. Nothing is there twice |
| The slot is taken | The photo goes beside it in the same mount |
| The mount or its layout is gone | A single photo |
| The patient was merged | The photo goes to the patient who was kept |
| Any other no | The photo stays with the reason, **Try again** and **Throw this photo away**. The others go on |
| Somebody leaves with photos that aren't in the chart yet | It asks, and says how many |
| The sign-in ends | The camera goes off. The photos wait under the cover for the same person, and nobody else sends them |

Photos are in the browser's memory until they are filed, and nowhere else. Which camera was chosen isn't kept either. The camera is off whenever another window or tab is in front, and at the end.

## A view taken again

After Next a photo is in the chart, and nothing there is ever deleted by this page. Who comes back to the view reads at once what becomes of both:

| | |
|---|---|
| The view has a slot, and one has Image Edit | The new photo is in the slot. The one before stays in the same mount, beside the slots, as "Retake:" and the view (`retakeMountImage`), as with an X-ray. It is never shared by itself |
| Without Image Edit, or it may not leave its slot | The new one goes beside the slots, and the page says so |
| No mount | Both stay as single photos |

The new file is with the server before the slot is emptied. Before each try the page reads the mount anew, so after a lost answer it sees what is done already, and does nothing twice.

## Differs from the Windows app

A browser that is ended within the 4 seconds loses the photo that shows, as nothing of it is kept on the device.

## To try on real devices

What the browsers say of themselves was read and not seen. A quarter of an hour with each of: an Android tablet, an iPad, a Windows computer with the intraoral camera. At a made-up patient.

| Try | Write down |
|---|---|
| Camera > Take pictures, and allow the camera | Does it ask once or each time? Is it the camera at the back? |
| Take one photo | The size that stands below it, and the size of the device's own camera app. Is it sharp? How long from the press to the photo? |
| Hold the device upright, on its side and upside down, one photo each | Does each stand upright below, and again in Imaging? |
| Same views as last time, with the photos from before | Is it taken by itself when it should be? Too early, or never? Which words helped? |
| The intraoral camera: choose it under Camera | Is it in the list? Its size? Does its own button do anything? |
| Turn the wireless network off, take two, turn it on again | Are both in the chart, once each? |
| Lock the device during a series, and unlock it | Does the camera come back? |

## Left out

- **Quick photos** without a set, and **videos**.
- **Light, zoom and focus** of the camera: the device does them by itself.
- **Several photos at once of which the sharpest is kept.**
