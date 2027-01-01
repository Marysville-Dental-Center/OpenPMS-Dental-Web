# An item's details (`image-info`)

The panel beside an image or a mount: what it is, when, of which teeth, by whom; its note and signature. Part of [Imaging](images.md).

**Status.** 2027-01-01. The Windows app's windows are read (at `87620d5e0d`, version 1.0.4): `FrmDocInfo`, `FrmMountEdit`, `FrmDocSign`, `FormToothPicker`, and `ImageSignaturePermissions.cs`, `ImageTeeth.cs`. Built,
in `web/src/modules/imaging` (`Info.tsx`, `Sign.tsx`, `ToothPicker.tsx`, `teeth.ts`, `changes/info.ts`): the details of an image and of a mount, the teeth, the note and the signature.
Against made-up answers so far.

## What it shows

| | An image or file | A mount |
|---|---|---|
| Category | Yes; a hidden one only if the item is in it, with "(hidden)". Not for an image in a mount: it has the mount's | Yes |
| Date, Time | To the second, as in the Windows app: "10:42:07 AM". Typed without seconds it is the full minute | The same |
| Provider | None, or one of the clinic's | The same |
| Description | Yes | Yes |
| Type | Document, Radiograph, Photo, File, Attachment | |
| Tooth Numbers | In the practice's numbering | |
| Print Heading | Yes | |
| Note | With the signature | Yes, without one |
| Colors | | Ground; texts and lines; ground of the texts, or clear |
| Flip on Acquire, Adj Mode After Series | | Yes |
| File name, file size | To read | |
| The other image of a 16-bit pair | Of the original: its category and day, how the display image was made from it, and **Open**. Of the display image: its mount and slot, or its category, and **Open**. Of both: how the sensor's software has turned the display image, as the two then lie differently, and below it the names of the rendering as they came, for the support (`listDocumentPairs`) | |
| Hint | In a mount: "This information is only for one individual mount item." | "The individual images on the mount have their own information windows." |

## What it checks, asks and saves

| One does | Permission | Checks, in this order | Saved with | In the log |
|---|---|---|---|---|
| Save an image's details | `ImageEdit` by its date; signed: `SignedImageEdit` too. Of a document that one made oneself within the hour `ImageCreate` is enough | Lengths; date and time are there and valid; a **later** date needs `ImageDelete` for the old one; teeth are teeth | `updateDocument` `ItemInfo` | Yes |
| Save a mount's details | `ImageEdit` by the mount's date; `SignedImageEdit` if an image in it is signed | Lengths; a category; date and time; a later date as above. A new category is that of its images too | `updateMount` `MountInfo` | Yes, and each signed image that got another category |
| Teeth | As for the details | Typed or clicked; "Also change this slot's teeth in this mount" | `updateDocument` `Teeth`, with `SlotTeethToo` | Yes |
| Write a note, sign | Not signed yet: `ImageSignatureCreate`; signed: `SignedImageEdit`. With its limit by date, if it has one | A changed note takes the signature away unless one signs again. The API signs over the file and the note; without the file nothing is signed | `signDocument` | Added, changed, removed, or the note changed |
| Cancel right after an import, a scan or a form, or leaving without saving | | The new item is taken back ([what then](images.md#what-it-checks-asks-and-saves)) | `deleteDocument` with `Reason` `Cancelled` | Yes |

- **The button that can't be used says why.**
- **A later date**, in words: "Not allowed to future date this image", both dates, and the permission `ImageDelete`.
- **Somebody else changed it meanwhile** (412): what was typed stays, what is stored shows beside it, and one saves again.
- **Only what was changed is sent.** Teeth alone are a save of their own, as in the Windows app, and so they are when the slot gets them too: then details and teeth are two saves, one after the other. If the
  second fails, the panel says so and keeps the teeth.
- **Signing:** with mouse, pen or finger; a signature pad later. What was signed is the version that one saw when one began: if somebody else changes the image or the note meanwhile, the note stays as typed and one signs again.
- **Only a single document or image is signed**, also one in a mount, which opens large for it; never a mount.

**The teeth** (`FormToothPicker`): upper teeth 1 to 16, primary A to J and T to K, lower 32 to 17. Dragging along a row chooses all in between. Buttons UR, UA, UL, LL, LA, LR for groups, Clear, and a
field to type in. The teeth of the slot are underlined. Stored in American numbers with commas, permanent ones first, each once. By keyboard: arrows and Space, or the field.

## Operations

`getDocumentView`, `getMountView` (the values and their `ETag`), `getDocumentSignature`, `getRecordAuditTrail` (**Audit Trail**, asked by the panel of the audit trail), `getReferenceData` (categories, providers), and the table above.
**Missing:** none.

## How the panel is divided

Title: date and description. Sections: the details and **Teeth**; at the bottom left **Audit Trail**, at the right **Save**. Of an image in a mount the line below the title says which
slot, with a link to the mount's own details.

**Note and Signature** is a panel of its own (`Sign.tsx`): the note, and below it the signature that is there, or the box to sign in. **Clear** takes the one that is there away with the next save.

## Where each old function went

| In the Windows app | In the web app |
|---|---|
| Item Info (Info, Alt+Enter) | **Info**; key Alt+Enter |
| Mount Information | **Info** of the mount |
| Edit Layout in it | [Mounts](mount.md) |
| Teeth (key T) | Section Teeth; key T opens it there |
| Signature (Sign, double click on the note) | **Note and Signature** in the menu of the image, **Sign** or **Change** below it, or a double click there |
| Open Folder, Open File | **Download**, if one has the right to export |
| Audit Trail, of an image only | The same: the panel of the [audit trail](audit.md#one-record) for this record, with the permission `ImagingModule` or `ChartModule`. Closed, it leads back here |
| Open, for the other image of a pair | The same, in the [viewer](viewer.md) |
| Properties of a chart letter | Its own place in Chart |

## Not done, not tried

- **Edit Layout**. Its button stands there and says that it is in the Windows app.
- The Windows app shows no audit trail of one mount, so there is no button for it. Its lines stand in the patient's.
- `ImageCreate` is enough for what one made oneself within the hour. The page doesn't know who made an image, so with
  `ImageCreate` it lets one of today be changed and the API decides.
- All providers are offered, not only those of the patient's clinic. Whether teeth are shown goes by the practice's setting (medical only), not by that of one clinic.
- Dragging over the teeth with a finger wasn't tried. Chart letters' properties were not read.
- What a signature pad needs in a browser isn't known.

## Related

[images.md](images.md) · [viewer.md](viewer.md) · [mount.md](mount.md)
