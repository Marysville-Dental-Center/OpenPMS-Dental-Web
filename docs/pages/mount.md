# Mounts (`mount`)

Part of [the viewer](viewer.md) and of [Imaging](images.md): a mount as it lies there, and, from phase 4 on, filling, rearranging and regrouping it.

**Status.** 2027-01-01. The Windows app's windows are read (at `87620d5e0d`, version 1.0.4). Built, in `web/src/modules/imaging`: how a mount is shown (`MountLayout.tsx`, `layout.ts`), and what is done
with the images in its slots (`Mounted.tsx`, `useDragging.ts`, `changes/`). Group into Mount makes a new one (`GroupIntoMount.tsx`, `changes/group.ts`). X-rays are taken into it, and again, on [X-ray Capture](capture.md). Its layout is changed in Edit Layout (`layout-edit/`).

**Read for it:** `User Controls/ControlImageDisplay*.cs` (seven files), `UnmountedBar.xaml.cs`, `Imaging/MountHelper.cs`, `MountRegroup.cs`, `MountSlotPlaces.cs`, `ImageTeeth.cs`,
`FrmMountGroup`, `FrmMountItemEdit`, `FrmMountLayoutEdit`, `FrmDocumentSizeMount`, `ControlImages.MountDrop.cs`, `ControlImages.Regroup.cs`.

## What it shows

**The sheet.** `Width` and `Height` of the mount are its measure; slots, texts and drawings are in these pixels. The ground is `ColorBack`.

| `ItemOrder` | What it is |
|---|---|
| 1, 2, 3 ... | A slot for a picture, and its number for people |
| 0 | A text: `TextFilled`, where the API sends it, otherwise `TextShowing` as it is stored, in `ColorFore` on `ColorTextBack` (may be clear), `FontSize` in points of the mount, never turned. It can't be chosen |
| -1 | An image that belongs to the mount and is in no slot. It isn't on the sheet but below it, under **Unmounted** |

All of the sheet shows, as large as there is room. A line below it says which slot is chosen, with its teeth, and then what was just moved, as long as that holds.

**A picture in its slot** (`placeInSlot`), in this order: it is flipped left to right, turned clockwise, moved by its crop, made larger or smaller, and cut off at the slot's edge.

| | |
|---|---|
| Without a crop | All of it fits after its turn, in the middle. The size is rounded to whole pixels, a half to the even one |
| With a crop | `CropX`, `CropY` is the crop's center from the picture's center, **to the right and up**, in pixels of the image itself. The crop's width fills the slot; its height isn't looked at |
| An old crop (`IsCropOld`) | Measured from the corner of the picture before it was turned. It is worked out anew for showing (`cropOf`). `prepareDocumentImage` stores the new one |

**An empty slot** shows its number, gray, as large as in the Windows app. A slot with an image has it small in its corner. Each slot has a thin gray line, the chosen one a light blue one
beside black.

**Images beside the mount** stand in a row, all of each picture, the right way around and without its crop, with their description below.

**Drawings** on a mount are in the mount's pixels. An image's own drawings don't show in the mount; findings of the image analysis do, inside their slot. They lie over the slots, also of an image that is opened large, on paper and in a file. The small picture in the list is without them.
**Draw** above the sheet has the same tools as [the viewer](viewer.md#what-it-checks-asks-and-saves), with the mount's color and the mount's scale. While a tool is chosen, clicks are for it and not for the slots; **Pan** or `Esc` ends that. Only the mount's own drawings are changed there, and
findings where they show.

**Moving around.** Arrow left and right go by number, up and down to the slot above or below, `Home` and `End` to the ends. `Enter` or a double click opens the image in the viewer. An empty
slot can be chosen, as that is where a new image goes.

## What one does with it

**Above the sheet**, for the chosen slot: **Pan**, **Adjust**, **Fit 1** | **Flip**, **-90**, **+90**, **180** | **...**, which is the menu that a right click or the menu key opens too. A button
that can't be used stays, can be reached, and says why when it is pressed: no slot is chosen, the slot is empty, the image is in no slot, a permission is missing.

| | |
|---|---|
| Pan | An image that is dragged goes to another place. Beside the pointer stands what will happen: "To slot 7", "Changes places with slot 7", "Out of its slot, to the unmounted images", or why not. `Esc` while dragging ends it. Dropped where it was or beside everything, nothing happens |
| Adjust | The picture is moved within its slot, by dragging or with the arrow keys. It is saved when it is let go, or when the key is: one save and one step back, however long it was held. `Esc` ends Adjust |
| Fit 1 | The chosen slot fills 95% of the view, as in the Windows app, with a larger picture. Here it stays so until the button is pressed again, and goes along to the next slot |
| Fit, 100%, −, + | Below the sheet: the whole mount larger and smaller, also with the wheel and the keys `+` and `-`. What is at the pointer stays there. Larger than the view, it is moved by dragging, by the scroll bars or with a finger, and it gets larger pictures where the small ones show too little; a drag then moves no image to another slot, which the line below the sheet says, and **Move to slot...** still does. While one slot shows alone, − and + lead back to the whole mount. In Adjust the wheel does nothing, as in the Windows app |
| Flip, -90, +90, 180 | As in [the viewer](viewer.md). A quarter turn also exchanges the crop's width and height |

**Key O**, or **Original** in the menu of a slot: the chosen image without what Enhance does to it, with "Original" in its corner. A DICOM image keeps its window, as that is how it is read. It is on the screen only, and
the next click, another slot or `O` again ends it. One that Enhance hasn't changed shows as it is, and the page says so. Of a picture in color the original shows only when it is saved, with the preset Original.

**Menu of a slot:** Open, Enhance, Original, Info, Teeth, Find Tasks | Move to slot..., Put another image here..., Adjust, Fit 1, Size/Rotation, Unmount, Retake X-ray..., Save as Single Image | Delete. An empty slot has Put an image here... and
Fit 1. **Of an unmounted image:** Open, Enhance, Info, Teeth, Find Tasks | Remount into the first free slot, which it names, Move to slot..., Save as Single Image, Delete. Info and Teeth: [an item's details](image-info.md). **Move to slot...** is the way without a mouse: a list of the slots, with teeth and which are empty. **Size/Rotation** opens beside the
mount and goes along to the slot that is chosen.

**From the list into a slot:** an image, photo or scanned page that is in no mount is dragged from the list or the strip onto a slot, or onto **Unmounted** to belong to the mount without a slot. Beside the
pointer stands what will happen: "To slot 4; the image there goes to the unmounted images", or why not. `Esc` ends it. Without a mouse, and with a finger: **Put an image here...** in the slot's menu,
with a list of what fits. `Ctrl+Z` takes it out again: it stands in the list in the category it came from, with the description and teeth it had, and the image that was in the slot is back in it. That goes only
while the image is where it was put and nobody has changed it since; otherwise the page says so and does nothing.

**Print, Export, Copy** in the menu of an image that is in a slot take it as the slot shows it, and of an unmounted one as it shows by itself ([Imaging](images.md#what-it-checks-asks-and-saves)).

**Delete** of an image in a slot asks and leaves the slot empty. With an empty slot chosen the key `Delete` deletes nothing and says so; for the whole mount, Delete stands in the mount's menu.

**Above it all:** **Undo**, **Info**, and in the mount's menu Redo, Info, Print, Export, Copy, Split into Single Images, Move to Patient... and Delete ([Imaging](images.md#what-it-checks-asks-and-saves)). Each change is saved at once by itself. `Ctrl+Z` and `Ctrl+Y` go through the moves, Adjust and turns, as long
as the mount is open. An image that comes back into its slot gets its crop and teeth again. Save as Single Image, Split and Delete ask before, as nothing takes them back; what was done before
them can't be taken back any more either.

**Retake X-ray...** in the menu of a slot goes to [X-ray Capture](capture.md) for that slot alone. Nothing has moved yet: only **Start** there puts the image beside the mount, where it stands
under **Unmounted** as "Retake: slot 9", and takes the slot again. A mount for photos says that its photos are retaken with the camera.

### Group into Mount

One or several single images of the list, by their menu or the button above the image. It opens beside the page and reads each image again first.

| | |
|---|---|
| Layout | **Grid**, or a layout of the practice, each with its number of slots. Another one also sets the description, the category and the order anew |
| Columns | Of a grid: at first so many that it is about square. Each slot is as large as the largest image after its turn, at most 2000 pixels on the longer side |
| Category | The one the images have in common, else that of the layout, else the first. Hidden ones aren't offered |
| Date | That of the oldest image, with its time; today when none has a date. Another day begins at midnight |
| Order | **By teeth**: each image goes to the first free slot with its first tooth, the others fill up from the oldest on. **By date**: the oldest first. **By hand**: the arrows beside an image change its place with the next one. By teeth is offered only where slots and images have teeth, and is then what it begins with |
| More images than slots | They go beside the mount, and the panel says how many |

Each image keeps its own date and description, gets the category of the mount, and the teeth of its slot when it has none. Drawings made on a single image stay on that image and don't show in the mount; the panel says so
when there are any. Afterwards the new mount is chosen. When one of the images was changed meanwhile, nothing is grouped: they are read again, the arrangement stays, and one presses the button
once more. When no answer comes, the page is closed until one is there, and only the very same can go again. To take it back, **Split into Single Images**.

### Edit Layout

In the mount's menu, in its details, and by a double click on a text of the mount. It stands on the page in place of the list and the mount, so that nobody goes to another image by mistake; what comes in meanwhile, such as an
import that was begun before, doesn't take it away. Nothing is saved before **Save**, and then all of it in one. Who goes elsewhere or presses **Cancel** is asked first when something was changed.

| | |
|---|---|
| The sheet | The outline of each slot with its number, whether it holds an image, its teeth and its rotation (in a small one only the number; the rest is in its tooltip), and the texts as they are stored. All are as large as the mount has them, so a low text is a low target; the Tab key reaches each. Images beside the mount are no part of the layout: they aren't shown, sent or changed |
| Moving | One drags a slot or a text, or its lower right corner for its size; it stays within the mount. The arrow keys move the chosen one by one pixel, with Shift by 50 |
| The chosen one | X, Y, width, height, **Rotate degrees when Acquire**, **Tooth Numbers**, **Text to show** with **Add Field**, **Font Size**, **Delete**. The teeth are copied to an image that comes into the slot; one that is there keeps its own |
| A slot with an image | Isn't deleted and doesn't become a text: the button and the field say why. It can be moved, and made larger or smaller |
| **Add Item** | As large as the last slot, near the upper left corner, and last in the order |
| **Item Order** | **Up** and **Down** exchange it with its neighbor. **Reorder All** asks, and then one clicks the slots in their order; **Stop** ends it, and the slots that weren't clicked keep their order behind the others. Numbers have no gaps, and texts have none |
| **Mount Width**, **Mount Height** | 1 to 20,000 and 1 to 10,000. What lies beyond the right or the lower edge then can't be seen, and the page warns of it |
| Above or left of the mount | Not saved. What was stored there before and isn't moved keeps nobody from saving the rest |
| A text with a birth date or a Social Security number | Who may not see them sees it masked as on the mount, and it stays as it is. Nor can they write a text that has one filled in |
| Somebody else has changed the mount | Nothing is saved, and what was changed here stays on the page. One can begin again from what is stored now |

### Decided, so that nobody mistakes an image

| Case | What shows |
|---|---|
| The mount isn't this patient's | Nothing of it; a sentence |
| An image in a slot isn't this patient's | "Not this patient's image". It isn't asked for, nothing of it is named, and it can't be opened |
| A picture is on its way | "Loading", and never the slot's number: the slot isn't empty |
| A picture can't be read, or there is no file | "Can't be shown", and not the number either |
| Several images in one slot | The one with the lowest number, as in the Windows app, and a sentence below the mount that there are more |
| Another image comes into a slot, or an image looks different now | The old picture goes at once. A late answer shows nowhere |
| The pictures are small | "Small pictures. Open one to read it." |

### What the picture must be

The mount turns, flips and crops itself, so it can't use the small pictures of the list, which are made with all of that. It needs **the whole image, made smaller, with brightness, contrast and
filters, but not turned, flipped or cropped, and with it the width and height of the image itself**, as crops are measured in those. The web server makes it from `getDocumentFile`
([design.md](../design.md#9-files-and-images)). Its address and the two numbers: [web-server.md](../web-server.md#pictures).

## What it checks, asks and saves

"Mount rule": `ImageEdit` with its limit against the **mount's** date, and `SignedImageEdit` when an image that is concerned is signed. "Image rule": the same against the **image's** date. What
somebody else has changed since is refused (412) with "An image was changed on another computer. The list has been refreshed; nothing was changed."

| One does | Permission | It asks or says | Saved with | In the log |
|---|---|---|---|---|
| Move to another slot; if that is taken, the two change places | Mount rule | | `placeMountImage` `MoveToSlot` | A crop |
| Adjust: move the picture in its slot | Mount rule | | `updateDocument` `Adjust` | Yes |
| Unmount, Remount | Mount rule | Remount: into the chosen slot, else the first free one; "Please select an item in the mount first." Here the menu names the first free slot, and **Move to slot...** has the others | `placeMountImage` `Unmount`, `Remount` | |
| Put a single image into a slot or beside | Image rule, for the image that leaves the slot too | Why one can't go in: another patient's, in a mount already, no image | `dropImageIntoMount` | Each image |
| Save as Single Image | Image rule | "Save this image as a single image? The mount keeps an empty slot." | `takeImageOutOfMount` | Yes |
| Split into Single Images | Image rule for each | "Split the mount ... into N single images? An empty mount without a note or drawings of its own is then deleted." | `splitMount` | Each image, and the mount |
| Group into Mount... | `ImageCreate`, and the image rule for each | Layout or a grid with its columns; order by hand, by teeth or by date; category, description, date; how many go beside the mount | `groupImagesIntoMount` | The mount, and each image |
| Size and Rotation of an image in its slot | Image rule | Flipped, degrees, zoom (100 is all of it); Fit, 100%, Fill. "Remove crop before attempting to change rotation." | `updateDocument` `Size` | Yes |
| Edit Layout: slots and texts, their place, size, order, teeth, rotation | Mount rule | A slot with an image isn't deleted. A text needs a font size. Rotation is 0, 90, 180 or 270. Nothing above or left of the mount | `saveMount`, all in one save | One line |
| Delete an image beside the mount, or in a slot | `ImageDelete` by date; signed: `SignedImageEdit` too | "Permanently delete this image?"; in a slot "Delete this image from within the mount?", and that the slot stays | `deleteDocument` | Yes |
| Retake X-ray | `ImageCreate`, and the mount rule | The mount wasn't made today: it asks, as for each series | `retakeMountImage`, at **Start** | Yes |

**Teeth:** an image takes the teeth of its new slot. If that has none, it keeps teeth of its own and drops those that its old slot gave it. The API does this.

**Turned images in a mount:** a quarter turn also exchanges the crop's width and height.

## Operations

To show it: `getMountView` and the pictures. To change it: the table above, `getMountWhole` (layout, and its `ETag`), `listMountDefs` and `getMountDefWhole` (layouts to group into).

**Missing, one member:** the filled text. A text of a mount can hold fields (`[MountDate]`, the patient's name, the subscriber's number, the practice's). The Windows app fills them
itself and hides what the person may not see; `getMountView` gives the text as it is stored. Proposed: one more member of its `Items`, the text with its fields filled, masks included. Until then
the page shows the names of the fields as they are stored, and in place of the birth date and the Social Security number their mask for who may not see them. What somebody typed there is [masked as on an image](images.md#how-the-page-is-divided).

## Where each old function went

| In the Windows app | In the web app |
|---|---|
| Click on a slot | The same; arrow keys |
| Pan, and dragging an image to another slot | The same; by keyboard **Move to slot...** in its menu |
| Adj | Button **Adjust**; arrow keys move the picture |
| Zoom slider, wheel, dragging the mount | Fit, 100%, − and + below the sheet, the wheel, and dragging once it is larger than the view |
| Zoom One | Button **Fit 1**, which stays on |
| Unmount | In the image's menu, or drag it to **Unmounted** |
| Unmounted bar: Remount, Delete, Retake, Single Image | The menu of an image under **Unmounted**. Retake is in the menu of the slot, as it is the slot's image that is taken again |
| Unmounted bar: Close | Not needed: the row is there as long as there are images in it |
| Size/Rotation (Item Size and Rotation on Mount) | In the image's menu; opens in place |
| Save as Single Image, Split into Single Images, Group into Mount... | The same words in the menus |
| Mount Information > Edit Layout; Edit Mount Layout; Edit Mount Item | **Edit Layout** in the mount's menu: the sheet itself, with a panel for the chosen slot. One **Save** for all |
| Reorder All | The same: one clicks the slots in their order |
| Double click on a text | The same: the layout opens with that text chosen |
| "Adjusted" on an image with filters | The same word in the slot; on the screen only, as there |
| Key O: the original | The same, and in the menu of the slot |
| Right click on a slot | The same menu, also at **...** and with the menu key |

## Not done, not tried

- Shown in Chromium with made-up pictures, looked at, and checked with axe; dragged there with a mouse and with a made-up finger. Not beside the Windows app on the same mount, not on a tablet, not in another browser.
- Text: the letters of another font break their lines elsewhere.

## Related

[images.md](images.md) · [viewer.md](viewer.md) · [../image-viewer.md](../image-viewer.md) · [../design.md](../design.md)
