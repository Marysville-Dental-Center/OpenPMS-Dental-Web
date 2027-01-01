# Setup of imaging (`setup-imaging`, `mount-editor`)

**Address** `/setup/imaging/{Page}` and `/setup/imaging/mounts/{MountDefNum}`, 0 for a new mount · sizes M and L, **phase** 6 and 4 · [parity.md](../parity.md#setup)

**Status.** 2027-01-01. Built: Devices, Mounts and the editor of a mount layout. Camera and Scanning belong to one computer and go to This computer.

## Imaging Devices

`FormImagingDevices`, `FormImagingDeviceEdit`. In their order, dragged. A device without a computer is there for all.

| | Rule | Read in |
|---|---|---|
| One | Needs a description. The old type XDR is shown, and saved, as Twain Radiograph | `FormImagingDeviceEdit:120` |
| Twain Name | Typed. The Windows app offers the names of the drivers of its own computer | `FormImagingDeviceEdit:58` |
| Delete | The shared capture settings of the device go with it | `deleteImagingDevice` |

## Mount Definitions

`FormMountDefs`, `FrmStandardTemplates`. All layouts as small pictures; dragged, or moved by one in the menu. What is changed here changes no mount that a patient has.

**Add standard templates** adds four layouts for X-rays and three for photos, each kind with the category one chooses. One whose name a mount has already, whatever its capitals, is left alone. It warns of a category for patient pictures.

## The editor

`FormMountDefEdit`, `FormMountDefGenerate`, `FormMountItemDefEdit`. **New:** everything is saved together; until then nothing has changed.

| | Rule | Read in |
|---|---|---|
| Places | Dragged, by their corner too, and moved with the arrow keys, always inside the mount. In numbers X and Y are 0 or more | `MountSlotPlaces.GetInside`, `FormMountItemDefEdit` |
| Numbers | In the order of taking, from 1; a text has none. Lower and Higher move one; Reorder All by clicking through them. Stopped before the last, the others follow in the order they had | `FormMountDefEdit:290` |
| Mount holds | X-rays or photos, for all its places, asked about before. An old mount with both counts as one for photos and says so | `MountDefEdit.SetMountType` |
| A place | Its turn is 0, 90, 180 or 270 degrees; teeth in the practice's numbering, with ranges; a photo has its kind, and whether it is a mirror shot | `FormMountItemDefEdit:130` |
| A text | Needs a font size. Add Field puts in what is filled in for the patient | `FormMountItemDefEdit:115` |
| Generate | Seven kinds from the size of one place; it takes the place of all there is | `FormMountDefGenerate:60` |
| Size | At most 20,000 by 10,000 | `FormMountDefEdit:560` |

**Operations:** `createImagingDevice`, `updateImagingDevice`, `deleteImagingDevice`, `reorderImagingDevices`, `getMountDefWhole`, `saveMountDef`, `deleteMountDef`, `reorderMountDefs`.
**Permissions:** `Setup`; the layouts can be read with `ImagingModule`.
