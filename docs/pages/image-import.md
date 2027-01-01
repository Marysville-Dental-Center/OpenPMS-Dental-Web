# New images (`image-import`)

Scan, import, paste, and files that come by themselves from a folder. Part of [Imaging](images.md). X-rays and the camera have their own place (`capture`, phase 4).

**Status.** 2027-01-01. Read in the Windows app at `08423b383`: what `ControlImages*.cs` and `ControlImageDisplay*.cs` do when something is brought in. The drivers of the scanners were not read, as no
scanner on USB is taken over (owner, 2026-12-31). Built is the way of one file into the store and the record (`web/src/modules/imaging/bring.ts`), and with it **Forms** of [Imaging](images.md). The rest: phases 2 and 4.

## What a new item gets

| | |
|---|---|
| Patient | The one for whom it was begun |
| Category | The chosen one, or that of the chosen item. If there is none, or it is hidden: the practice's (`ImageCategoryDefault`), else the first that isn't hidden. In a mount: the mount's |
| Date | A scan, a pasted picture, a form: now. A file: the day it was last changed |
| Type | DICOM: radiograph, with its heading and a first window. Other pictures: photo. Anything else: document |
| Turn | As the photo itself says; in a slot of a mount as sent |
| Description | Empty, until somebody writes one |
| Teeth | In a slot: the slot's |

## What it checks, asks and saves

| One does | Permission | Steps | Saved with |
|---|---|---|---|
| Import, files dropped on a category | `ImageCreate` | Choose files. Dropped ones: asks before copying, "Copy files into this folder as new documents?" Each by itself; one that fails is named, the others go on. The last one is chosen, its [details](image-info.md) open | `uploadDocumentFile`, `createDocument` |
| Files dropped on a mount | `ImageCreate`; into a taken slot as in [mounts](mount.md) | Images only. They fill the free slots from the chosen one on; "Not enough slots in the mount for the number of files selected." | The same, with `MountItemNum` |
| Paste | `ImageCreate` | A picture or files from elsewhere: as above. An item copied in this app: a copy with everything but the signature | The same, or `copyImages` |
| Scan, one page or many | `ImageCreate` | The scanner in the network; many pages become one PDF. Then the details; Cancel there takes it back | The same |
| Import Automatically | `ImageCreate` | A folder; Start; each new file goes into the next free slot, or in as a single image, and then leaves the folder. Files that were there before are left alone | The same |
| Forms | `ImagingModule` | [Imaging](images.md) | The same, with `Origin` `ImagesForm` |

Each new document is entered in the log by the API. `FileKey`, made once for each file, makes it safe to send again. A file that was given but not recorded is taken back with `discardDocumentFile`, but not while nobody knows whether it was recorded. Too
large or empty: the API says so, and the page names the file and the limit.

## Decided, so that no image gets into another chart

1. **The patient and the slot are fixed when one begins**: at the click on Scan or Import, when a file is dropped, at Start. They go with the file. Whoever is shown when it is ready changes nothing.
2. **The panel names the patient** for whom files are being brought in, as long as it goes on.
3. **Import Automatically stops when another patient is chosen**, when one signs out and when its panel closes, and says so. It doesn't go on for the new patient by itself.
4. **A file leaves the folder only after the API has recorded it.**
5. **Who signs in after another** never goes on with the other's imports.
6. **What couldn't be saved stays in the page** with its name and the reason, and can be sent again. When one leaves, the page asks. Nothing is kept in the browser.

## Operations

`uploadDocumentFile`, `createDocument`, `discardDocumentFile`, `deleteDocument`, `copyImages`, `getDocumentStore` (the largest size), `prepareDocumentImage`. Scanners of the practice: G10 in
[parity.md](../parity.md#operations-that-are-missing). Nothing else is missing.

## How it is divided

Buttons in the toolbar of Imaging; a panel with one line for each file: picture or kind, name, how far it is, category. The category can be changed for all at once before they are sent.

## Where each old function went

| In the Windows app | In the web app |
|---|---|
| Scan Document, Radiograph, Photo | **Scan**, with the type as a choice |
| Scan Multi-Page Document | The same |
| Import; files dropped from Windows | **Import**, or drop them on the page |
| Import Automatically: Change, Start, Close | The same, in Chrome and Edge. The browser asks for the folder each time |
| Go To | The folder's name shows; a browser can't open it in Windows |
| Paste | **Paste**, Ctrl+V |
| Screen Snipping Tool | Windows+Shift+S, then **Paste** |
| Settings of the scanner on this computer | With the scanner, in Setup |

## Not done, not tried

Only Forms is built, and tried against made-up answers. Whether a browser may delete files of a folder that a person chose, and how often it asks, has to be tried.

## Related

[images.md](images.md) · [image-info.md](image-info.md) · [mount.md](mount.md) · [../design.md](../design.md#9-files-and-images)
