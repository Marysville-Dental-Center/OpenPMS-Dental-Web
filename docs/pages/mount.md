# Mounts (`mount`)

Part of [the viewer](viewer.md) and of [Imaging](images.md): a mount as it lies there, and, from phase 4 on, filling, rearranging and regrouping it.

**Status.** 2026-12-31. The Windows app's windows are read (at `08423b383`). Built: how a mount is shown (`MountLayout.tsx` and `layout.ts` in `web/src/modules/imaging`). Not built:
everything that changes one.

**Read for it:** `User Controls/ControlImageDisplay*.cs` (seven files), `UnmountedBar.xaml.cs`, `Imaging/MountHelper.cs`, `MountRegroup.cs`, `MountSlotPlaces.cs`, `ImageTeeth.cs`,
`FrmMountGroup`, `FrmMountItemEdit`, `FrmMountLayoutEdit`, `FrmDocumentSizeMount`, `ControlImages.MountDrop.cs`, `ControlImages.Regroup.cs`.

## What it shows

**The sheet.** `Width` and `Height` of the mount are its measure; slots, texts and drawings are in these pixels. The ground is `ColorBack`.

| `ItemOrder` | What it is |
|---|---|
| 1, 2, 3 ... | A slot for a picture, and its number for people |
| 0 | A text: `TextFilled`, where the API sends it, otherwise `TextShowing` as it is stored, in `ColorFore` on `ColorTextBack` (may be clear), `FontSize` in points of the mount, never turned. It can't be chosen |
| -1 | An image that belongs to the mount and is in no slot. It isn't on the sheet but below it, under **Unmounted** |

All of the sheet shows, as large as there is room. A line below it says which slot is chosen, with its teeth.

**A picture in its slot** (`placeInSlot`), in this order: it is flipped left to right, turned clockwise, moved by its crop, made larger or smaller, and cut off at the slot's edge.

| | |
|---|---|
| Without a crop | All of it fits after its turn, in the middle. The size is rounded to whole pixels, a half to the even one |
| With a crop | `CropX`, `CropY` is the crop's center from the picture's center, **to the right and up**, in pixels of the image itself. The crop's width fills the slot; its height isn't looked at |
| An old crop (`IsCropOld`) | Measured from the corner of the picture before it was turned. It is worked out anew for showing (`cropOf`). `prepareDocumentImage` stores the new one |

**An empty slot** shows its number, gray, as large as in the Windows app. Each slot has a thin gray line, the chosen one a light blue one beside black.

**Images beside the mount** stand in a row, all of each picture, the right way around and without its crop.

**Drawings** on a mount are in the mount's pixels. An image's own drawings don't show in the mount; findings of the image analysis do, inside their slot. Not built yet.

**Moving around.** Arrow left and right go by number, up and down to the slot above or below, `Home` and `End` to the ends. `Enter` or a double click opens the image in the viewer. An empty
slot can be chosen, as that is where a new image goes.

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
| Unmount, Remount | Mount rule | Remount: into the chosen slot, else the first free one; "Please select an item in the mount first." | `placeMountImage` `Unmount`, `Remount` | |
| Put a single image into a slot or beside | Image rule, for the image that leaves the slot too | Why one can't go in: another patient's, in a mount already, no image | `dropImageIntoMount` | Each image |
| Save as Single Image | Image rule | "Save this image as a single image? The mount keeps an empty slot." | `takeImageOutOfMount` | Yes |
| Split into Single Images | Image rule for each | "Split the mount ... into N single images? An empty mount without a note or drawings of its own is then deleted." | `splitMount` | Each image, and the mount |
| Group into Mount... | `ImageCreate`, and the image rule for each | Layout or a grid with its columns; order by hand, by teeth or by date; category, description, date; how many go beside the mount | `groupImagesIntoMount` | The mount, and each image |
| Size and Rotation of an image in its slot | Image rule | Flipped, degrees, zoom (100 is all of it); Fit, 100%, Fill. "Remove crop before attempting to change rotation." | `updateDocument` `Size` | Yes |
| Edit Layout: slots and texts, their place, size, order, teeth, rotation | Mount rule | A slot with an image isn't deleted. A text needs a font size. Rotation is 0, 90, 180 or 270. Nothing above or left of the mount | `saveMount`, all in one save | One line |
| Delete an image beside the mount | `ImageDelete` by date; signed: `SignedImageEdit` too | "Permanently delete the image selected below?" | `deleteDocument` | Yes |
| Retake X-ray | `ImageCreate`, and the mount rule | Before the capture begins: `CheckOnly` | `retakeMountImage` | Yes |

**Teeth:** an image takes the teeth of its new slot. If that has none, it keeps teeth of its own and drops those that its old slot gave it. The API does this.

**Turned images in a mount:** a quarter turn also exchanges the crop's width and height.

## Operations

To show it: `getMountView` and the pictures. To change it: the table above, `getMountWhole` (layout, and its `ETag`), `listMountDefs` and `getMountDefWhole` (layouts to group into).

**Missing, one member:** the filled text. A text of a mount can hold fields (`[MountDate]`, the patient's name, the subscriber's number, the practice's). The Windows app fills them
itself and hides what the person may not see; `getMountView` gives the text as it is stored. Proposed: one more member of its `Items`, the text with its fields filled, masks included. Until then
the page shows the names of the fields as they are stored.

## Where each old function went

| In the Windows app | In the web app |
|---|---|
| Click on a slot | The same; arrow keys |
| Pan, and dragging an image to another slot | The same; by keyboard **Move to slot...** in its menu |
| Adj | Button **Adjust**; arrow keys move the picture |
| Zoom One | Button **Fit 1** |
| Unmount | In the image's menu, or drag it to **Unmounted** |
| Unmounted bar: Remount, Delete, Retake, Single Image | The menu of an image under **Unmounted** |
| Unmounted bar: Close | Not needed: the row is there as long as there are images in it |
| Size/Rotation (Item Size and Rotation on Mount) | In the image's menu; opens in place |
| Save as Single Image, Split into Single Images, Group into Mount... | The same words in the menus |
| Mount Information > Edit Layout; Edit Mount Layout; Edit Mount Item | **Edit Layout** in the mount's menu: the sheet itself, with a panel for the chosen slot. One **Save** for all |
| Reorder All | The same: one clicks the slots in their order |
| Double click on a text | The same, in the layout |
| "Adjusted" on an image with filters | The same word in the slot, with the filters. Not built |
| Right click on a slot | The same menu, also at **...** and with the menu key |

## Not done, not tried

- No button changes a mount yet. The rules, saves and undo for moving, unmounting, taking out, splitting, drawing and the layers are written and tested
  (`web/src/modules/imaging/changes`); retaking and the window of its slots aren't. No "Adjusted", no zoom of the whole mount.
- Drawings and findings on a mount don't show; a line above it says so, with their number.
- Shown in Chromium with made-up pictures, looked at, and checked with axe. Not beside the Windows app on the same mount, not on a tablet, not in another browser.
- Text: the letters of another font break their lines elsewhere.

## Related

[images.md](images.md) · [viewer.md](viewer.md) · [../image-viewer.md](../image-viewer.md) · [../design.md](../design.md)
