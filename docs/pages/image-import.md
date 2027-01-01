# New images (`image-import`)

Scan, import, paste, and files that come by themselves from a folder. Part of [Imaging](images.md). X-rays and the camera have their own place (`capture`, phase 4).

**Status.** 2027-01-01. Read in the Windows app at `87620d5e0d`, version 1.0.4: what `ControlImages*.cs` and `ControlImageDisplay*.cs` do when something is brought in. The drivers of the scanners were not read, as no
scanner on USB is taken over (owner, 2026-12-31). Built are **Import** with files dropped on a category or a mount, **Paste**, **Scan** ([scan.md](scan.md)), and **Forms** of [Imaging](images.md). The rest: phases 2 and 4.

## What a new item gets

| | |
|---|---|
| Patient | The one for whom it was begun |
| Category | The chosen one, or that of the chosen item. If there is none, or it is hidden: the practice's (`ImageCategoryDefault`), else the first that isn't hidden. In a mount: the mount's |
| Date | A scan, a pasted picture, a form: now. A file: the day it was last changed |
| Type | By the ending of its name. DICOM (`.dcm`, `.dicom`): radiograph, with its heading. Other pictures, as the Windows app counts them: photo. Anything else, also a PDF or a video: document |
| Ending | As the file has it. A file without one that begins as a picture does gets that picture's, any other `.txt` |
| Turn | As a JPEG itself says (Exif), in a slot of a mount too |
| Description | Empty, until somebody writes one |
| Teeth | In a slot: the slot's |

## What it checks, asks and saves

| One does | Permission | Steps | Saved with |
|---|---|---|---|
| Import, without a mount | `ImageCreate` | Choose files. One by itself goes at once, and its [details](image-info.md) open; who leaves them without saving takes it back. Several stand in the panel first, where their category can be changed | `uploadDocumentFile`, `createDocument` |
| Files dropped on a category, or on the list below them | `ImageCreate` | Not on a hidden one. Several: asks first, with the patient, the category and how many. No details open; the last one is chosen | The same |
| Import while a mount is open, or files dropped on it | `ImageCreate` | Images only. They fill the free slots from the chosen one on, or from where they are dropped, and then those before it. Too few: "Not enough slots in the mount for the number of files selected.", and none goes. No details open | The same, with `MountItemNum` |
| Photos into a new photo mount: **New "..." from files...** in the menu Camera, one line for each layout that has slots for photos | `ImageCreate` | Choose files. They stand in the panel with the slot of each and what it should show; the category is the practice's for the camera (`VideoImageCategoryDefault`), or somebody chooses one, never one for patients' pictures (P). More photos than slots: as above. The mount is made when the first photo goes, so that none stays empty, and only once: after an answer that was lost the same `MountKey` goes again. Then as into an open mount. On a tablet "Choose files" offers its own camera | `createMountFromDef`, then the same, with `MountItemNum` |
| Paste (`Ctrl+V`) | `ImageCreate` | A picture, such as a part of the screen: a photo of this moment, kept as the browser gives it (PNG), and its details open as of one file. With a mount open it goes only into an empty slot that is chosen: "Choose an empty slot in the mount first." Files that were copied in Windows: as with Import, and only by `Ctrl+V`, as a browser shows them to no button. Not while one writes, or in a panel | The same |
| Paste an item that was copied in this app | `ImageCreate` | A copy with everything but the signature, for this or another patient. Of an image the details open, as of one file, and **Cancel** takes it back; with a mount open it goes into the empty slot that is chosen. A mount becomes another mount in the category. What was copied without drawings comes without them. The page knows it by the picture: point by point the one that **Copy** has made, by the same person, since the page was opened. Otherwise, as from another window of the browser or changed in another program, it is a new photo | `copyImages` |
| Scan, one page or many | `ImageCreate` | The scanner in the network; one page stays a picture, several become one PDF. Kind, category and description stand in the panel, and the pages are seen before they are filed ([scan.md](scan.md)) | `POST /app/scans/{ScanId}/file` of the web server |
| [Import Automatically](scan.md#import-automatically), at the arrow beside Import, in Chrome and Edge on a computer | `ImageCreate` | A folder; Start; each new file goes into the next free slot, or in as a single image, and then leaves the folder. Files that were there before are left alone | `uploadDocumentFile`, `fileCapture` |
| Forms | `ImageCreate`. The API asks only for `ImagingModule` | [Imaging](images.md) | The same, with `Origin` `ImagesForm` |

**Each file by itself**, one after another: waiting, on its way, there, failed. It is "there" only with the number of its document. One that fails doesn't stop the others, and says why; **Try again** goes on where it ended, with the
same `FileKey`. That is so too when no answer came to `uploadDocumentFile`: nothing is recorded yet, and its line says that it isn't known whether the file arrived and that trying again is safe. It goes again only when somebody
presses that. When nobody knows whether one was **recorded** (`createDocument`), after no answer or a fault of the server, there is no **Try again**, its file stays, and its line says to look in the list. Forms does both the same way. Each one that is there has **Info**, its details, after which the panel comes back, and **Take back**,
which asks and then deletes it (`deleteDocument`, `Reason` `Cancelled`). In the Windows app the details open after each file of several in turn, and Cancel there deletes that one.

**What can't go is said at the file, before anything is sent:** an empty one, one that is too large, the same content twice in one choice, a folder, a name whose end can't be a file's (`Extension` of `uploadDocumentFile`), and for a mount
what is no image. How large a file may be says only `getDocumentStore` (`MaxFileBytes`); when it names no limit, the page knows none, and the API's refusal stands at the file. The API refuses no kind of file.

**Files of another page**, such as those of an e-mail: `<Inside id="image-bring" PatNum files onDone onCancel />` (`web/src/modules/imaging/inside/image-bring.tsx`) is the same import within that page. Each file has a tick, a date, filled in
with the one that the page gives, and a description, filled in with its name without the ending; one category is for all, at first the practice's usual one. What a file is its first bytes say and not its name: a JPEG called `.png` gets the
ending of a JPEG, and a PDF or a picture (JPEG, PNG, GIF, BMP, TIFF) whose bytes say nothing of the kind can't go. As such files come from strangers, only pictures, X-rays and PDFs, by
their first bytes, begin ticked; others say that they are neither and can be ticked. Programs, scripts, web pages, links and documents with macros can't go at all, known by the end of their name or by their first bytes. **Import** itself takes any kind of file, as the Windows app
does. Each one that is there leads to its image and has **Take back**. **Done** tells the page which came in, with their `DocNum`; when none did it
is **Cancel**. Without `ImageCreate` the button **Import** names the permission.

**DICOM:** such a file goes in as it is. The Windows app reads it at the import and keeps its first brightness and contrast (`WindowingMin`, `WindowingMax`) with the record; one that it can't read is taken all the same. Here the page
works them out from the same grays right after the file is there (`prepareDocumentImage`), behind the open page: [the first window](../image-viewer.md#the-first-window). Until then, and when it can't, all grays show.

Each new document is entered in the log by the API. `FileKey`, made once for each file, makes it safe to send again. A file that was given but not recorded is taken back with `discardDocumentFile`, but not while nobody knows whether it was recorded.

## Decided, so that no image gets into another chart

1. **The patient and the slot are fixed when one begins**: at the click on Scan or Import, when a file is dropped, at Start. They go with the file. Whoever is shown when it is ready changes nothing. When that is another patient by then, a word says to whom it went.
2. **The panel names the patient** for whom files are being brought in, as long as it goes on.
3. **Import Automatically stops when another patient is chosen**, when one leaves Imaging or signs out, and when its panel closes, and says so. It doesn't go on for the new patient by itself. The files that had come and weren't
   imported stay in the folder and are named. So it is in the Windows app too. One that may have been imported, or not, is named as such and stays.
4. **A file leaves the folder only after the API has recorded it.**
5. **Who signs in after another** never goes on with the other's imports.
6. **What couldn't be saved stays in the page** with its name and the reason, and can be sent again. Who leaves while files are on their way, or after one that failed, is asked. The one on its way comes to its end and a notice says so, with
   the patient; those after it aren't sent. What is there stays. Nothing is kept in the browser.

## Operations

`uploadDocumentFile`, `createDocument`, `discardDocumentFile`, `deleteDocument`, `copyImages`, `getDocumentStore` (the largest size), `prepareDocumentImage`. Scanners of the practice: G10 in
[parity.md](../parity.md#operations-that-are-missing). Nothing else is missing.

## How it is divided

Buttons in the toolbar of Imaging; a panel that names patient and category, with one line for each file: name, kind, size, day, how far it is, and the slot in a mount. The category can be changed for all at once before they are sent.

## Where each old function went

| In the Windows app | In the web app |
|---|---|
| Scan Document, Radiograph, Photo | **Scan**, with the type as a choice |
| Scan Multi-Page Document | The same |
| Import; files dropped from Windows | **Import**, or drop them on a category or on the open mount. Elsewhere on the page they do nothing. The window for choosing files opens where the browser was last, not in the folder of the practice's setting |
| Import Automatically: Change, Start, Close | The arrow at **Import**, in Chrome and Edge. The folder is chosen once after each sign-in |
| Go To | The folder's name shows; a browser can't open it in Windows |
| Paste | **Paste**, Ctrl+V |
| Screen Snipping Tool | Windows+Shift+S, then **Paste** |
| Settings of the scanner on this computer | With the scanner, in Setup |

## Not done, not tried

Import, Paste and Forms are tried against made-up answers, in Chromium at 1280, 1024 and 820 pixels, by keyboard and with axe; not against the API's trial server and not with a real scanner's or camera's files. Import reads each
file whole into the browser's memory to work out its SHA-256, so a very long film may be too much for it; the line says so then. The Windows app can send new images of some categories to an image analysis by itself; the web app
doesn't.

**Scan** was tried against made-up scanners only. What is decided for it: [scan.md](scan.md). **Import Automatically** wasn't tried with a folder on a server in the network, nor in Edge or on Windows ([what was tried](scan.md#what-was-tried)). Deleting the chosen files of a folder after an import is not built.

## Related

[scan.md](scan.md) · [images.md](images.md) · [image-info.md](image-info.md) · [mount.md](mount.md) · [../design.md](../design.md#9-files-and-images)
