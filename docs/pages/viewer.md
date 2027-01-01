# Image viewer (`viewer`)

`/images/{DocNum}`, and the same inside [Imaging](images.md): one image large, or a [mount](mount.md); brightness, filters, drawing, measuring, comparing.

**Status.** 2027-01-01. The Windows app's windows are read (at `87620d5e0d`, version 1.0.4). Built for phase 1: the page (`web/src/modules/imaging/pages/viewer.tsx`) around the part that shows one gray image
([image-viewer.md](../image-viewer.md)). Built of phase 4: **Enhance** (`Enhance.tsx`, `useEnhance.ts`), with presets; **Draw** with all of its tools (`drawing/useDrawing.tsx`, `drawing/DrawBar.tsx`, `drawing/TextForm.tsx`); **Crop, Flip, -90, +90, 180** (`DocumentPicture.tsx`) and **Size/Rotation** (`SizeRotation.tsx`).

**Read for it:** `FormImageViewer.cs`, `ControlImageEnhance.cs`, `FormImageEnhance.cs`, `FormImageFloat.cs`, `WindowImageFloatWindows`, `ControlImageDisplay*.cs`, `ControlImageDock.cs`,
`FrmDocumentSize`, `FrmImageDrawEdit`, `FormImageDrawColor`, `FrmImageFilter`, `FrmImageScale`, `FrmPearlLayers`, `FormImages.cs`, `ImageSignaturePermissions.cs`.

## What it shows

| | |
|---|---|
| The line above | Of a mount "Image i of n"; "Taken 1/12/2027"; "Tooth: 3" or "Teeth: 3, 4" in the practice's numbering; the keys |
| The image | Whole, at its full depth, with crop, turn, flip, brightness, contrast, filters and drawings |
| Order in a mount | Slots with an image, by their number. Not the images beside the mount |
| The patient | In the patient's header, as on every page of theirs. The page tells the frame whose image it is (`useWhose`), as its address has no patient in it. The browser's own title has no name |
| While the full image is on its way | The small one, and "Loading full image" |
| Findings of the image analysis | In their colors, by layer. Until an answer comes: how far it is |

**Moving around.** `Left`, `Right`: previous and next image, and it stops at the ends. `Home`: fit. `+`, `-`, wheel: zoom at the pointer. 100% is one pixel of the image on one of the screen.
`A`: to the Enhance controls. `T`: teeth. `O`: the original, until the next click. `Esc`: back to where one came from.
`M`: the magnifier, a circle at the pointer that shows the picture 2 times, then 4 times as large, then off. `S`: the spotlight, a circle in which the grays (of a photo each color) are spread from black to white; `Ctrl` with the wheel
sizes it. Both follow the pointer, work on X-rays, photos and mounts, have buttons beside the picture, and stay on from one image to the next until the person signs out. They change nothing and aren't on paper or in a file. In a mount the picture of the slot below the
magnifier comes larger.
While a slider or a field has the focus, the keys are its own.

## What it checks, asks and saves

"Image rule": `ImageEdit` with its limit against the image's date, and `SignedImageEdit` for a signed image. In a mount, drawing goes by the mount's date. Without the right the controls stay and
say which permission is missing.

| One does | Permission | It asks or says | Saved with | In the log |
|---|---|---|---|---|
| Brightness, contrast, gamma, sharpen, smooth, auto contrast, invert, Reset | Image rule | | `saveImageAdjustments`, when the slider is let go, not before | Old and new settings |
| All in mount... | Image rule for each | "Give all N images of this mount these settings?" Then how many were not changed, and why. A DICOM image keeps its window | `saveImageAdjustments`, all in one call | Each image |
| Save as preset..., Rename, Update, Delete | `ImageAdjustPresets` | Name; "Delete the preset ...?" | `createImageAdjustPreset`, `updateImageAdjustPreset`, `deleteImageAdjustPreset` | Yes |
| Flip, Rotate Left, Rotate Right, Rotate 180 | Image rule | "Remove crop before attempting to change rotation." | `updateDocument`, `Reason` of each | Yes |
| Crop | Image rule | "Crop to Rectangle?" Single images only | `updateDocument` `Crop` | Yes |
| Size/Rotation | Image rule | Flipped, degrees (of a single image also parts of one), Reset of the crop or of all; in a slot Zoom, Fit, 100% Pix, Expand Fill | `updateDocument` `Size` | Yes |
| Text, Pen, Line, Polygon, Edit Points, Eraser, Change Color | Image rule | "Text is required." A finding of the image analysis can't be erased singly | `createImageDraw`, `updateImageDraw`, `deleteImageDraw`, when the pen is let go | No |
| Set Scale | Image rule | Known length of a line that one clicks, or pixels for each unit; decimals; unit | The same, one scale for each image or mount | No |
| Measure | Image rule to keep it, none to look | "Draw a line before using measure.", "A scale must be set before using measure." Whose scale it is stands beside each length | As a text, if one wants. With the first **Measure** under Draw the practice's scale is stored too: below | No |
| Color and background of the next drawing, Filter (drawings shown or not), Layers | | | Not stored: for this session | |
| Delete annotations | Image rule | "Delete annotations for the currently selected ...?" | `deleteImageAnalysis` | As the API says |

**Presets that are always there** (window; gamma; the rest): Original (0 to 255; 1), Caries (25 to 230; 0.9; sharpen 40), Endo (0 to 255; 1.1; sharpen 30, auto contrast), Perio (0 to 255; 1.3;
sharpen 20, smooth low). Then the practice's own.

**Brightness and contrast of DICOM** are changed like those of any other image; presets, Reset and the key `O` don't touch its window, and the page says so there.
One that has none yet gets its first ones from who opens it: [the first window](../image-viewer.md#the-first-window). That is no change that somebody made, so it needs no permission to change images, and `Ctrl+Z` doesn't take it back.

**How Enhance works**

- **Saved by itself:** with the mouse when the slider is let go, with the keys when they rest for 0.3 seconds or when somebody goes on, a tick box and a preset at once. Until the answer comes the
  image shows what was chosen; after a no, what is stored. What is the same as before isn't saved.
- **`Ctrl+Z`, `Ctrl+Y`,** and the same in the **...** menu for who has no keyboard, as long as the image is open. "All in mount" can't be taken back, and nothing before it.
- **A preset is pressed** when the image looks like it, however it came to that. Of two with the same look it is the first.
- **An own preset** is renamed, updated or deleted by right click on it (or the menu key), and by the **...** behind the presets, which belongs to the own one that was chosen last. So one chooses it,
  moves the sliders, and updates it.
- **Below 960 points of width** the controls stand under the image, closed at first. **Enhance** or the key `A` opens them, and so does Enhance beside the list and in a mount.
- **After a change** a gray image isn't sent again: the server says that its samples are the same. A picture in color comes anew with its look in it, so it changes when the slider is let go and not
  before, and the key `O` says that its original shows only by the preset.
- **Dragging with the right button** on a gray image, also beside the list, changes contrast (sideways) and brightness (up and down) and saves at the end. On a picture in color it changes nothing and says so: there the sliders do it.

**How turning and cropping work**

- **A right click** on the image, without dragging, opens the **...** menu there, with Flip and the three turns on top.
- **Above the image:** Crop, Pan | Flip, -90, +90, 180. Each click saves by itself, and the image turns when the server has said yes. Without that it lies as it did. `Ctrl+Z` takes one after the other
  back, together with what Enhance did.
- **Flip** changes left and right on the screen, however the image is turned: one on its side is turned the other way around with it.
  A crop keeps its place from the image's center, so beside the middle it then shows the part that lay opposite.
- **Crop:** one drags a rectangle with mouse, pen or finger, or sets two corners with the arrow keys (`Shift`: ten pixels) and `Enter`. The corners stay on what shows; in the Windows app they may lie beside
  it. After the question it is saved, the image shows whole, and the mode is Pan again. `Cancel` keeps the mode for another rectangle, `Esc` ends it.
- **Cropped aside**, even only to one side, an image isn't turned by the three buttons, as another part of it would show then. A crop in the middle stays as it is when a single image is turned. **Size/Rotation**, like
  that of the Windows app, still turns one whose crop lies straight above, below or beside the middle.
- **In a mount** an image shows here as its slot shows it. A quarter turn exchanges the width and height of its crop, so that the same part stays in view. **Crop** is for single images; the button says so. Nothing else of
  the mount changes.
- **Size/Rotation** opens beside the image, above Enhance, from the **...** menu. Of a single image: flipped, degrees (also parts of one, and less than 0), Remove crop, Reset all. In a slot: flipped, whole degrees, zoom
  (100 is Fit), and **Fit**, **100% Pix** and **Expand Fill**, which put the image in the middle of its slot; each takes what is typed with it. Fit is how the crop of an image in a slot is removed. When the image is
  turned in another way meanwhile, the fields follow. Of an image that is in no slot of its mount it isn't offered.
- **Print, Export, Copy** (`Ctrl+C`) and **Download** stand in the **...** menu too ([Imaging](images.md#what-it-checks-asks-and-saves)).
- **A crop of an old version** is stored anew with today's numbers (`prepareDocumentImage`) before anything else of it changes.

**How Draw works**

- **Draw** opens its tools above the image, in place of the other buttons, and the color and a sentence below them. `Esc` gives up the line that is begun, then the tool, then closes Draw. Each line, point or
  deletion is saved at once; it shows meanwhile, and nothing is done to it until the answer is there. `Ctrl+Z` and `Ctrl+Y` go through them together with the turns and Enhance.
- **By keyboard:** with a tool chosen, the arrows move a cross on the image (`Shift`: ten points of the screen), and `Enter` is the click. In **Edit Points** `Enter` takes hold of a point and lets it go. **Fingers:** one draws, two zoom.
- **Line:** two clicks or one drag. Begun at the last point of a line, it goes on with that line.
- **Edit Points:** a point is dragged, or a place between two, which makes a new one. `Shift` and a click removes a point, and so does a click while **Remove** is on. A finding of the image analysis keeps its last points.
- **Measure:** pointing at a line gives the length of all its parts, a click keeps it there, **Write** puts it on the image as a text. Everybody may look; to write needs the right to draw.
- **Whose scale counts:** of a single image its own, and without one the practice's usual one (`ImagingDefaultScaleValue`). On a mount only the mount's, also for one of its images that is opened large. Without a scale no length is told,
  and the **Measure** above the image says "pixels".
- **The first Measure under Draw** of a single image that has a line and no scale stores the practice's usual one with it, as the Windows app does, so that the image is measured the same when the practice changes its own. Only for who may draw, only by that press, and it is
  no step of `Ctrl+Z`. What the image has is read before: a scale that somebody has set meanwhile stays and counts. When it can't be stored, one measures all the same and is told.
- **Set Scale:** a click on a line of known length, its length, and **Calculate**; or the number typed. One scale for each image or mount, the new one in place of the old.
- **Text:** a click begins one there, and its fields stand in place of the tools until it is saved or given up: the text, its size as it looks now and in the image's own points (one follows the other; a new one looks 8 points large), its place, its color, and
  the background or none. The image shows at once what they say; a click or a drag puts it elsewhere, `Enter` saves it. A text that is there is dragged to another place, or a click opens it, with **Delete** too. When a colleague has changed it meanwhile, what one hasn't touched
  follows theirs, and where both have changed the same one is told before it is saved. Words and size of a finding stay as they are. The words of a text that
  shows [with masks](images.md#how-the-page-is-divided) stay too: it can be moved, colored and erased, and what is saved are the stored words, never a mask. After **Write** the tool is Text, as in the Windows app, so that the length can be moved.
- **When the practice uses an image analysis,** its program link counts: every text on an image shows in the size that is set there, also on paper and in a file, and the fields of a text show that size and can't change it, as in the Windows app. The text keeps the size it is
  stored with. While the link is turned off, nothing of its findings shows. Where the link says that findings don't show at first, a line below the image says which are hidden, with **Show them**.
- **Layers** stands beside Draw, and beside the list below the image, as soon as the image analysis has found something on the image or the mount (`drawing/Layers.tsx`). It opens the switches: all of it, each kind with its color and how many there are, and the parts of the teeth, which are hidden at first. They count for
  every image for as long as the person is signed in, and for what is printed, exported and copied. What is hidden is said below the image with **Show them**, but for the parts of the teeth. No tool finds what doesn't show.
- **What a finding says** stands at the pointer while it rests on its area and no tool is in use. Under Layers the same words are in a list, for who has no pointer.
- **Delete annotations...**, under Layers, takes away all that was found on the image, of a mount on the one in the chosen slot. It needs the right to change the image, asks first, and there is no way back. What people drew stays.
- **How far the analysis is** stands below the image in the words of the Windows app, such as "Timed out. Can be sent again." Of an image that was never sent, or has its result, it says nothing.
- **Pen, Polygon:** with the button held down; by keyboard `Enter` begins and ends it. A polygon is filled. A point comes when the pen has gone three pixels of the image, as in the Windows app. A way of more than 4,000 points goes on in a second drawing.
- **Change Color:** a click gives a drawing the color that is chosen, also a finding, and a text the background too.
- **Filter** hides what people drew, on all images and mounts, until it is pressed again or the person signs out; findings stay. A line below the image says so, with a button to show it. Print, Export and Copy leave it out too, as in the Windows app, and say that; **Print All in Category** has it.
  Choosing a tool shows it again.
- **Edit Points, Measure and Set Scale** show while Line or one of them is chosen, as in the Windows app, and always for who may not draw.
- **The color** is that of the next drawing. It stays from image to image until the person signs out; on a mount it begins with the mount's. So does the background of a text, which for an image by itself is black or white, whichever can be read better with the color.
- **An image of a mount** isn't drawn on: the button says so, and the drawing is done in the mount.

**When a save is refused** the image goes back to how it is stored, and the reason shows. When somebody else changed the image meanwhile, it is read again and says so. What was typed stays.

**EOBs and amendments** (`FormImages`): the files of an insurance payment, a preauthorization or an amendment are no images of the patient's folder. They get a section on the page of the payment or
amendment, with the same viewer: print, copy, export, import, scan, paste, delete. Operations: `attachEob`, `deleteEobAttach`, `getEobFile`, `getEhrAmendmentFile`. It asks before an amendment's file
is replaced ("This will delete your old file. Proceed?"). Deleting a payment's EOB needs `InsPayEdit` by the payment's date.

## Operations

Flip, rotate, crop, Size/Rotation: `updateDocument`, `prepareDocumentImage`. Enhance: `saveImageAdjustments`, `listImageAdjustPresets`, `getImageAdjustPreset`, `createImageAdjustPreset`, `updateImageAdjustPreset`, `deleteImageAdjustPreset`. Phase 1: `getDocumentView`, `getMountView`, `getDocumentFile`; `logAuditLines` before a [download](images.md#what-it-checks-asks-and-saves); `getImagesModule` opens the patient's record first, so that the opening is in the log also when somebody comes by a link. Phase 4: the
table above, `getImageAnalysis`, `saveImageAnalysis`, `prepareDocumentImage`, `saveDocumentThumbnail`, `saveMountThumbnail`.

**Missing:** none.

## How the page is divided

```
┌───────────────────────────────────────────────────────────────────────────────┐
│ Crop Pan | Flip -90 +90 180 | Draw  Measure               Enhance  Layers ... │
├─────────────────────────────────────────────────────────────┬─────────────────┤
│ Image 3 of 18 | Taken 1/12/2027 | Teeth: 3, 4               │ Enhance         │
│                                                             │  presets        │
│                                                             │  brightness ... │
│                   the image                                 │  filters        │
│                                                             │  Reset          │
│                                                             │                 │
├─────────────────────────────────────────────────────────────┴─────────────────┤
│ Small pictures of the mount, or of the category                               │
└───────────────────────────────────────────────────────────────────────────────┘
```

## Whose image it is

The rules of [Imaging](images.md#whose-image-it-is), and:

- A window of its own (**Show on second monitor**) either follows the selected patient or has the pin and the colored bar. It always shows name, age and picture of the patient.
- When the patient changes, a window that follows is emptied before it asks for anything.
- The other image of a pair opens only if it is the same patient's. `IsPairOfAnotherPatient` is said in words, without the image.

- **The patient comes from the image.** The page reads whose image it is, selects that patient, and has the opening entered in the log; only then does anything of it show. If the
  patient's list is still in memory, the frame shows it while the opening is on its way; the image itself waits for the server in any case. Going on within a mount is no new opening.
- **Another patient is selected meanwhile,** here or in another window: the image goes at once, and the page says so, with a button that selects its patient again.
- **A window that begins with an image** (a second tab, a bookmark) stays on its patient, with the pin and the colored bar. It neither leads other windows to that patient nor goes along.

- **Ahead of time** the page fetches the next image of the mount and then the one before, each once the one before it in this order is there. Only images of this patient. They show only when
  somebody opens them and the server has agreed, and leave the memory 5 seconds after the page doesn't need them any more.

## Where each old function went

| In the Windows app | In the web app |
|---|---|
| Double click on an image: viewer | The same, or `Enter`; `/images/{DocNum}` |
| Double click in the viewer: close | `Esc` or **Back**. A double click on the image is too easily made by mistake while panning |
| Zoom slider, Fit, 100% | Buttons, wheel, keys; the number can be typed |
| Fit 1, Adj, Unmount | [Mounts](mount.md) |
| Crop, Pan, FlipH, -90, +90, 180, Size/Rotation | The same words as in [parity.md](../parity.md); Size/Rotation in the **...** menu, in place |
| Enhance window, and Enhance beside the viewer | One panel |
| Slider for brightness above the image | In Enhance; dragging with the right button as before |
| Ctrl+Z, Ctrl+Y for Enhance | The same |
| Draw with Color, Text, Pen, Line, Polygon, Edit Points, Measure, Set Scale, Eraser, Change Color, Filter, Close | Under **Draw**, in the same order |
| Edit Text, Edit Color, Filter Image Drawings, Image Scale | In place, beside what is drawn |
| Show Layers | Panel **Layers**: shown or not, pathology, other findings, parts of the tooth, each with its color |
| Floating windows; drag the title out | **Show on second monitor**, or a tab of its own |
| Windows menu: Left, Right, Center, quarters, Other screen | The computer's own way to place windows |
| Dock This, Close Others, Show All | Not needed: a tab is closed or found in the browser |
| EOB Images window | Section of the payment, the preauthorization, the amendment |

## Not done, not tried

- An image can't be sent to an image analysis from here, neither by a button nor by itself. What it found shows, and how far it is.
- **Color photos** come from the web server with their brightness, contrast and filters, at most 4096 points long (`Full` with `Colors`, [web-server.md](../web-server.md#pictures)): one request for either kind, and the answer's type says which it is. Of a larger one the page
  says how large it is; its zoom, its size and its crop are those of the real one. What the page still has isn't sent again while the server says that it is the same. Not the file itself: it lacks these,
  and a browser would turn it as the camera says, which the record does already. They are turned, cropped, made larger, smaller and moved
  like an X-ray (`ZoomView` in `web/src/ui/image-viewer`), also beside the list. **Measure** stays above them, off, and says how one measures here: with a line, under **Draw**.
- The small pictures below, **Show on second monitor**, the other image of a pair.
- How findings of the image analysis were drawn in the Windows app was read only as far as a mount needs it.
- The sending of images to the service, and the routines that print EOBs, were not read.

## Related

[images.md](images.md) · [mount.md](mount.md) · [image-info.md](image-info.md) · [../image-viewer.md](../image-viewer.md) · [../ui.md](../ui.md#several-windows-and-monitors)
