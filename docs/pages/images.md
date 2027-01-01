# Imaging (`images`)

`/patients/{PatNum}/images`. The patient's images under their categories, the chosen one beside them, and what one does to whole items: find, print, copy, export, move,
delete. Its parts: [the viewer](viewer.md), [mounts](mount.md), [an item's details](image-info.md), [new images](image-import.md), [before and after](before-and-after.md).

**Status.** 2027-01-01. The Windows app's windows are read (at `87620d5e0d`, version 1.0.4). Built for phase 1, in `web/src/modules/imaging`: the page, with the list, the strip, the chosen image, mount,
video or PDF, note and signature, in the look of the design; and what one does to a whole item: the menu of list and strip, Info, Teeth, Note and Signature, Delete, Move to Patient, Find Tasks, another category; blank forms of the practice; and to several: Delete, Group into Mount; Print, Export and Copy; and what is opened and how wide the list is stay for the person. Mount / Acquire stands there and says that it is in the Windows app; **Camera** is a menu with the way to the [Unassigned captures](unassigned-images.md). The images of a mount can be moved, turned and taken out ([mounts](mount.md)). Against made-up answers so far. What is still missing stands [below](#not-done-not-tried).

**Read for it:** `Main Modules/ControlImages*.cs` (nine files), `ImageSelector.xaml.cs`, `WindowingSlider`, `ZoomSlider`, `Forms/FormImagePickerPatient*.cs`, `Api/Images/ImagesCalls.cs`.
Of `Imaging/ImageStore.cs` only the parts that file, move and delete.

## What it shows

**The list.** Categories in the practice's order, each with its items.

| | Rule of the Windows app |
|---|---|
| Categories | All that aren't hidden, empty ones too. A hidden one only if this patient has something in it, with "(hidden)" behind its name |
| Order in a category | By day, without the time; the oldest first, or the newest first where the practice set it so (`ImagingOrderDescending`). On the same day documents before mounts, then by number |
| A row | Picture of its kind (document, X-ray, photo, file, mount), "date: description"; what doesn't fit shows when the mouse rests on it |
| Left out | Images in a mount (the mount stands for them), chart letters (they are in Chart) |
| Category that is no image category any more | Shown in the first one |
| Small pictures in place of rows | For a category marked for it in Setup (`M` in its `ItemValue`): picture, date, description |
| Opened and closed | Kept for each person, by category. Collapse All, Expand All. A category that opens because something in it was chosen by a link isn't kept |
| The list put away | **Hide the list** gives the image the whole width, and **List** above the image brings it back. Not kept, as in the Windows app |
| Width of the list | Kept for each person. One drags the edge between list and image, or moves it with the arrow keys; 160 to 480 points |
| A chosen category | Stays chosen from patient to patient |

**The chosen item** is in the viewer beside the list. Above it stand its name, date, teeth and provider; of a mount its name, date, provider, number of images and note. Below it, for a document only: its note, and its signature as it was drawn, or "Document or note has changed since it was signed". The signature is opened in the page with the text that the API gives for what
is signed now; the name of who signed by a button stands there in letters.

| What is chosen | What opens |
|---|---|
| Image, X-ray, mount | The viewer |
| PDF | The browser's own PDF view, in its place, without the browser's buttons: **Print** above it enters the print in the log, and a copy is given out by **Download** alone. With the preference "PDF files always launch in a separate window" (`PdfLaunchWindow`) it isn't read here: **Open**, or a double click in the list, shows it on its own page in another window of the browser |
| Video | The film with buttons of the page: **Play**, one frame back or forward, **Half speed**, and where it is. It opens paused where the chosen part (`Trim`) begins and stops where that ends; with the slider one comes to the rest. The browser's own buttons aren't there, as they would give the file out without a line in the log. A kind that the browser can't play says so |
| Any other file | Its name and size, and **Download** |
| No file in the store | "File not found" and its name. Everything else about the item still shows |
| The note holds the file | `convertDocumentNote` makes a file of it first, for whoever chooses it. When the note has only an address where the file lies, or can't be read, it says so. Such an address the page doesn't open: it asks no other server for anything. The Windows app fetches the file, but only from the practice's own server or its own computer; one that lies elsewhere somebody gets and imports |

## What it checks, asks and saves

All checks are the API's; the page asks beforehand only so that a button can say why it can't be used. "By date" is the permission's own limit against the day of the item.
What the security log says is written by the API with the save.

| One does | Permission | It asks or says | Saved with | Phase |
|---|---|---|---|---|
| Open the page | `ImagingModule` | The patient was deleted, or is archived and `ArchivedPatientSelect` is missing: says so and shows nobody | `getImagesModule`, which enters the opening in the log | 1 |
| | | Nothing, also when it can't be done: the next opening does it again | Then, behind the open page, `adoptPatientFiles`, marked as something the page does by itself: files that somebody has put into the patient's folder come into the list, and what lies in a category that is gone into the first one. An X-ray in DICOM among them gets its [first brightness and contrast](../image-viewer.md#the-first-window) (`prepareDocumentImage`) | 4, built |
| Choose an item | | "Document was previously deleted", "Mount was previously deleted": the list is read again | | 1 |
| Open or close a category, width of the list | | Nothing. If it can't be kept, it lasts until the person logs off | `setUserOdPrefs`, a moment after the last change and marked as something the page does by itself: a row `ImageCategoryExpanded` for each open category, and `ImageSelectorWidth` | 4, built |
| Move to another category | `ImageEdit` by date; signed: `SignedImageEdit` too | "Move to another category?", with the item and the category. Not into a hidden one. A mount goes with its images | `updateDocument` or `updateMount`, `Reason` `Category` | 4, built |
| Print | | With what is drawn on it | `logPrinting` `Image` or `Mount`, `Printed`, before the browser's print window opens; without that line it doesn't open. A PDF opens in a panel: `ImagePdf`, `Previewed` when it shows there and `Printed` at each press of Print | 4, built |
| Print All in Category | | Images and PDFs, no mounts; what isn't printed stands there by name, and the button says when there is nothing to print | For each image one line `Printed`, and then one print window for up to 50 of them. Each PDF is printed by itself | 4, built |
| Download | `ImageExport` by date | The file as it is stored, of any kind. Of an image it says that brightness, turning, crop and drawings aren't in it | `logAuditLines` `ImageExported`, then `getDocumentFile` with `Attachment`. Without the line in the log no file is given out | 1 |
| Export, Export TIFF | `ImageExport` by date; of a mount by the mount's | As it shows, with what is drawn on it. TIFF only of an image that is one | `logAuditLines` `ImageExported`, before the file is given out; for an image in a mount with the number of both. Without the line there is no file | 4, built |
| Copy (`Ctrl+C`), Copy without drawings | | With what is drawn on it, or without | `logAuditLines` `ImageCopied`, before it is copied; without the line nothing is | 4, built |
| Delete | `ImageDelete` by date; signed: `SignedImageEdit` too | Asks with description and day, and says when it is signed and when the other image of a 16-bit pair goes along; of a mount, how many images go. Refused while a sheet, a task or a laboratory order has it. Then the item above it is chosen | `deleteDocument`; `deleteMount` with `WithImages`, the images that were seen in it | 4, built |
| Delete several | As above, for each | One question with each by name and day, and what goes along; below them those that stay, each with the reason | The same, one after another, as the API has no save for several | 4, built |
| Group into Mount... | `ImageCreate`; `ImageEdit` by date and `SignedImageEdit` for each | Only single images ([mounts](mount.md#group-into-mount)) | `groupImagesIntoMount` | 4, built |
| Move to Patient... | `ImageCreate`, for the patient who gets it; `ImageDelete` by date; signed: `SignedImageEdit` too | Not to the same patient; not while a task, a laboratory order, a sheet, a statement or a saved treatment plan has it. Asks, and says what goes along: a whole mount, the other image of a pair | `moveImagesToPatient`, which enters it in the log of both patients | 4, built |
| Import, files dropped on a category or a mount, Paste (`Ctrl+V`) | `ImageCreate` | [New images](image-import.md) | `uploadDocumentFile`, `createDocument` | 4, built |
| Forms | `ImageCreate`, as for every import | A panel that names the patient and the category, with the practice's blank forms (`listPracticeFiles`); each press adds one. Without any: says how they get into the list | `getPracticeFile`, then as a [new image](image-import.md) with `Origin` `ImagesForm`. Its [details](image-info.md) open; Cancel there takes it back, and so does leaving without saving | 4, built |
| Find Tasks | | The tasks that have this document attached, in a panel; a press opens the task. Not for a mount, as none can be attached | `listTaskAttachments`, `searchTasks` | 4, built |

**Delete and Move to Patient can't be taken back.** Right before the question the item is read from the server, so the question names what is there now, and the save goes with that
version. If somebody changed it since, nothing is done. When no answer comes, the page says that it may have been deleted or moved, reads the list again, and never sends it a
second time by itself.

**A new one stays when its details are saved.** Until then, whoever goes to another page or patient, opens another panel or logs off is asked "Leave without saving?", and leaving takes it back as Cancel does, once. The audit
trail over the details is no leaving. While a save of them is on its way, or nobody knows whether it was saved, nothing is deleted: the page says that it stays. When it can't be taken back, or nobody knows whether it was,
a notice names the file and the patient. Of a tab or browser that is closed, a page that is loaded anew and somebody who logs off or is logged off nothing is promised: the browser or the page asks, nothing is deleted on
the way out, and the new one stays in the list.

**Several, one after another.** `Ctrl` and a click adds an item or takes it away, `Shift` and a click takes all from the last one on, among the items of the open categories. By keyboard `Shift` with up and
down takes more, `Ctrl` with up and down goes along without choosing, and `Ctrl+Space` adds. For a finger there is **Choose several** above the list: each tap adds or takes away until it is pressed again.
One of them shows, and above it stands how many are chosen and what can be done with all of them. `Esc`, a plain click or **Choose only one** leaves one.
When one of several can't be deleted, the others are, and a bar above the image names each that is left and why; those stay chosen. When no answer comes for one, it ends
there, and also at an answer that the others would get too: the sign-in has ended, the right is missing, too many requests, a fault of the server. The bar names that one, and those for which nothing was sent. Nothing is sent a second time, and nothing in the name of somebody who signs in meanwhile.

**What leaves the program is what the person sees** (Print, Export, Copy): turned, flipped and cropped, with the stored brightness and filters; an image of a mount as its slot shows it; a mount with its
ground, texts, and the numbers of empty slots. The page draws it from the picture that the web server makes, whose longer side has at most 4,096 points for Print and Copy; Export has each point of the image, up to 16,384 on a side and 67 million in all. A mount has at most 8,192. The picture is made first, then the line is
entered, and then the file, the clipboard or the print window gets it. Nothing goes on once somebody else has signed in. The file has the stored name: PNG for a PNG, GIF or BMP, otherwise JPEG; a mount its description and day, never the patient.
On paper a mount has a heading, and an image when **Print Heading** is set in [Info](image-info.md): name, birth date, day, provider, description, teeth. A mount that is wider than high lies across the paper. `Ctrl+C` copies a marked text as ever, and the image only when no
field or panel has the keyboard; in an open mount it is that of the chosen slot.
No picture of the list, the strip, the viewer or a picker can be dragged out of the browser as a file: the way out is **Export**, with its permission and its line in the log.

**To another category** an item is dragged onto the category or any item in it. Beside the pointer stands where it would go or why it can't; `Esc` ends it. At its upper and lower edge the list goes along. Nothing is asked or sent when it is there already. Of several only
one goes at a time, as in the Windows app. By keyboard and with a finger: **Category** in [Info](image-info.md). `Ctrl+Z` doesn't take it back; one drags it back.

**Move to Patient** opens beside the image. The other patient is found with the same search as everywhere, by name, birth date, phone or number, and stands there with the birth date; this
selects nobody. The question names both patients with birth date and number. Afterwards the page goes to the item at the other patient, as the Windows app does, and nothing of it stays in what the page
remembers of the first one: not its row, its details, its pictures, nor a mount that held it.

**The picker** (`FormImagePickerPatient`, for a sheet, an e-mail, a task) is the same list with one image beside it and OK. Built: a part that the page or panel of another module
has within it, `<Inside id="image-picker" ...>` (`web/src/modules/imaging/inside/image-picker.tsx`), so that nothing typed there is lost. `<Inside id="image-file" ...>` gives the chosen one as a file instead: a picture as it shows, a PDF as it is stored; a claim attaches it. `<Inside id="image-ticks" ...>` has small pictures with a box at each, under the categories that the practice has chosen for claims, for who takes several: Attachments for the Claim. Under the list the chosen one shows as in Imaging, a PDF too, so that
nobody takes one by its name alone; **Choose**, a double click or `Enter` takes it. What the caller can't take (a mount) stays in the list and says why. Its list is `getImagesToChoose`, which also decides
who may choose for what, and every picture is asked for with the same words. It saves nothing. No other module uses it yet.

## Operations

| For | |
|---|---|
| The list | `getImagesModule` with `Parts=List`; with `DocNum` or `MountNum` the chosen item comes along |
| Small pictures | `getDocumentThumbnail`, `getMountThumbnail`, for rows with `HasSmallPicture`; `If-None-Match` with `SmallPictureVersion` |
| Small pictures that aren't there | `saveDocumentThumbnail`, `saveMountThumbnail`, with the version that the picture was made of. See [below](#small-pictures) |
| The chosen item | `getDocumentView`, `getMountView`, `getDocumentFile`; its signature: `getDocumentSignature` |
| The heading of a print | `getPatient` with `ForPrint`, which gives the whole birth date for paper; the providers from `getReferenceData` |
| Group into Mount | `getMountDefWhole`, and the layouts from `getReferenceData` with `MountDefs` |
| Categories, settings | `getReferenceData` with `Defs`, `Prefs` and `UserOdPrefs` (the person's own); `setUserOdPrefs` |
| The picture itself | The web server: [Pictures](../web-server.md#pictures) |
| All else | In the table above |

**Missing:** none.

## How the page is divided

```
 Imaging                                          Camera v  Import  Paste  Forms  Mount / Acquire
╭────────────────╮ ╭───────────────────────────────────────────────────────────────────────────────╮
│ Expand All ... │ │ Full mouth   11/20/2026 · provider · 17 images         Open large  Info  ...  │
│ > Forms      2 │ ├───────────────────────────────────────────────────────────────────────────────┤
│ v X-rays     3 │ │ Small pictures of the chosen category                                         │
│   1/12: Bite.. │ ├───────────────────────────────────────────────────────────────────────────────┤
│   1/12: Full.. │ │ The chosen item on a dark ground: viewer, mount, PDF, video                   │
│ > Photos     3 │ ├───────────────────────────────────────────────────────────────────────────────┤
│                │ │ Note and signature, or the unmounted images, if there are any                 │
╰────────────────╯ ╰───────────────────────────────────────────────────────────────────────────────╯
```

The image beside the list has the buttons for its size, **Brightness** and **Layers**; the filters, the buttons for turning, and measuring, are in the viewer (**Open large**, a double click on the image or in the list, or `Enter`). A mount shows whole,
as large as there is room, with buttons and a menu for its slots ([mounts](mount.md)). Info stands above the image.

**One menu** for an item: a right click in the list, the strip or on the image itself (a finger that rests on it does the same), the menu key, or **...** above the image. On the image it begins with Flip and the three turns. Who opens it on an item chooses that one, so that the menu is always for what shows. In it, as far as it fits the item: Open large, Enhance, Info,
Teeth, Find Tasks | Print, Export, Export TIFF, Copy, Copy without drawings, Download | Split into Single Images, Group into Mount... | Move to Patient..., Delete. A category has **Print All in Category** in its own menu, and beside the list when it is chosen. With several chosen it has Group into Mount... and Delete, for all of them. Keys for the chosen item: `Alt+Enter`, `T`, `A`, `Delete`; in an open mount they are for the image of the chosen slot, and without a chosen slot for the mount.

**From the list into a mount:** while a mount is open, a single image is dragged from the list or the strip onto a slot ([mounts](mount.md#what-one-does-with-it)).

On a tablet held upright the list is away until **List** is pressed, and the strip is how one goes from image to image.

**What is chosen stands in the address**, `?document=61` or `?mount=7`, so Back, a bookmark and a second tab come to the same item. The address takes it when the choice has rested for a
moment, as a browser allows only so many changes in a short time. Of images that one passes quickly with a held arrow key only the last is read; meanwhile the place
of the image is empty and doesn't show the one before.

**Long lists.** List and strip make only the items near the view. Tried with 500 images in one category.

**What is drawn shows,** and what the image analysis has found, but for the parts of the teeth, which the Windows app hides at first too. An image in a mount shows what is drawn on the mount over its slot. What was drawn on it before it came
into the mount doesn't show there; a line above it says so, as it shows again once the image is taken out. While the mount isn't read, or can't be, the image says that instead of showing nothing, and Print, Export and Copy wait for it. A PDF has nothing drawn on it, in neither program; a TIFF is an image like any other. Mounts, photos and the small picture that comes first have the filters in them.

**Birth dates and Social Security numbers in texts.** Who may not see birth dates (`PatientDOBView`) or Social Security numbers (`PatientSSNView`) sees them masked in texts on images and mounts, as in the Windows app: on the screen, in what a
screen reader says, and in the picture to choose from for another form. The page doesn't know the patient's own and doesn't ask for them, so it goes by the shape, and by a word before it such as DOB: every full date, nine digits written as such a number, and
four digits after SSN (`drawing/masks.ts`). Tooth numbers, lengths, a year alone and times stay, and so do the words of the image analysis. What is printed, exported, copied or stored is whole.

**The strip** (`PictureStrip`) is a list of small pictures: arrows choose, `Home` and `End` go to the ends, `Enter` or a double click opens, a right click or the menu key asks for the
menu. It gets rows and a function that asks for a picture. Pictures are asked for when they come near the view.

### Small pictures

They are the API's, and the same for everybody: 100 by 100 points, the item as it looks without drawings. Where there is none, as for a new image or one that somebody has just turned, the first page that has the item in view makes one of
the record and the picture of it, one after another, and gives it to the API; then the list shows it. That is no opening and has no line in the log. If the item has changed meanwhile, the picture isn't taken and shows nowhere. Of a
video it is the frame where it begins to play, with a play mark and the length, made when somebody first opens it. Of a PDF or another file there is none, and of an image that can't be read neither: the strip says the kind in words.

## Whose image it is

The page must never show one patient's image as another's. So it was decided:

1. **Another patient, another page.** List, strip and viewer are made anew for each `PatNum`. What was asked for before is given up, and an answer that still comes shows nowhere.
2. **Another picture, another element.** A browser shows the old picture in an element until the new one has come. So each image, and each new version of it, has an element of its
   own, which is empty at first.
3. **A new file belongs to the patient for whom it was begun**, whoever is shown when it is ready. See [new images](image-import.md).
4. **A link to an item that isn't this patient's** shows "This image is not in the patient's list", not the image, and the page doesn't even ask for it. An answer that
   names another patient than the page isn't shown either. `/images/{DocNum}` takes the patient, and the patient's bar, from the item.
5. **A picture that can't be read** leaves words in its place, never the picture before it.
6. **The bar and the page agree, or the page is empty.** Between the moment another patient is selected and the one when that patient's page stands, nothing of the one before shows.
7. **After a "no" nothing stays:** when the server refuses (a right was taken away, a patient archived), what was read before goes too.
8. **Each opening asks the server,** in the person's name and not as something the page does by itself. What is still in memory shows only once the server has said that it is the right one
   (`If-None-Match`).
9. **Nothing of a picture is kept** once its element is gone: the browser's memory for it is given back. Only the full picture of an image stays for 5 seconds, for who goes there and back,
   and in the viewer those of the [next image and the one before](viewer.md#whose-image-it-is).

## Where each old function went

| In the Windows app | In the web app |
|---|---|
| Tree of categories and items | List at the left, same order and words |
| Collapse All, Expand All | Above the list |
| Click on the chosen item once more: reads it anew | Not needed, as changes come by themselves. **Fit** in the viewer |
| Ctrl or Shift and click: several items | The same in the list, for Delete and Group into Mount. The strip chooses one |
| Double click on an image: a window of its own | `/images/{DocNum}`; with Ctrl in a second tab |
| Double click on another kind of file | **Download** |
| Drag to another category | The same, a mount too; by keyboard **Category** in Info |
| Drag onto the mount that shows | The same ([mounts](mount.md)) |
| Files dropped onto a category | The same ([new images](image-import.md)) |
| Drag out to another program | **Export** |
| Right click: Print, Delete, Info, Find Tasks, Split into Single Images, Group into Mount... | The same menu, also at **...** and with the menu key |
| Print, with Print All in Category; Delete | The same in the menus; key Delete. All in Category is one print for the images and one for each PDF, not a single one |
| Info, Teeth, Sign | [An item's details](image-info.md) |
| Enhance, and the two sliders | [Viewer](viewer.md) |
| Scan, Import, Import Automatically, Paste | [New images](image-import.md) |
| Unsaved photos, at the arrow of Camera | **Unassigned captures** in the menu Camera. It leads to the page for all patients; who has none of its three rights (Image Create, Image Edit, Image Delete) hears so there |
| Mount / Acquire | The same button, for who has Image Create. It opens [Taking X-rays](capture.md), with the mount that is open, if one is |
| A photo mount, at the arrow of Camera | **New "..." from files...** in the menu Camera: [photos from files](image-import.md#what-it-checks-asks-and-saves) go into its slots. Taking them with the camera: [Taking pictures](camera.md) |
| Camera | **Same views as last time** and **Take pictures** in the menu Camera lead to [Taking pictures](camera.md) |
| Quick photos, Video window | Not there yet |
| Export, with Export TIFF; Copy, with Copy without drawings | The same in the menu; key Ctrl+C. The browser asks where the file goes, or puts it among the downloads |
| Forms, with the names at its arrow | **Forms**: the names in a panel |
| Move to Patient... | In the item's menu |
| Slider for brightness and contrast in the toolbar | **Brightness** below the image, and above a mount for the image in the chosen slot: two sliders, saved when one is let go, and `Ctrl+Z` takes it back. An X-ray by itself shows each step at once, a slot and a color photo when the slider is let go. Dragging with the right button on an X-ray does the same |
| Buttons of other programs | **Other programs**, at the end of the toolbar, when Setup has put any there ([program-links.md](program-links.md)). A web address opens; one that starts a program says that it opens only from the Windows app |
| Note and signature below the image | The same |
| Panel of the image analysis below the tree | Layers in the [viewer](viewer.md) |
| "Loading...", and a notice with Refresh when there is no answer | The states that all pages have; what was shown of the patient goes at once |
| Keys A (Enhance), T (Teeth) | The same. Enhance opens the image large, at its controls |
| Ctrl+Shift+P (Camera) | To be tried, as some browsers use it themselves. The button works everywhere |

## Not done, not tried

- **Videos:** which part plays is chosen in the Windows app (**Set start**, **Set end**), and so is **Save frame as photo**. The whole file comes before it plays, so a long film lets one wait. Tried with a made-up film in Chromium.
- Other files aren't opened: one downloads them.
- An image of more than 4,096 points is made smaller for Print and Copy; Export has each point (`/app/images/{DocNum}/Whole`) and what is drawn on it, and **Download** gives the file as it is stored.
- The images of a category are one print, and each PDF is printed by itself: it is a stored file, which the web server doesn't join with others.
- Printing was tried as far as the browser's print window, and its pages as a PDF; not on a printer.
- A signature from a signature pad can't be opened or checked here.
- Tried in Chromium at 1280, 1024 and 820 pixels with made-up answers, by keyboard and with axe. Not in another browser, not on a real tablet, not against the API's trial server, and not
  compared with the Windows app on the same data.

## Related

[viewer.md](viewer.md) · [mount.md](mount.md) · [image-info.md](image-info.md) · [image-import.md](image-import.md) · [../ui.md](../ui.md) · [../parity.md](../parity.md)
