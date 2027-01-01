# This computer (`this-computer`)

**Address** `/setup/this-computer` · **size** M · **phase** 4 · [parity.md](../parity.md#setup)

The windows are `FormPrinterSetup`, `FormPrinterEdit`, `FormImagingSetup`, `FormCameraSettings`, `FrmCameraSettingsControls` and
`FrmCaptureSettings`, read at [OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. A first part: how close things stand, how the server knows the computer, and what the browser does by itself with
printers and images; and beside it the scanners and printers in the network.

**Permission:** none for the computer's own part. Nothing is sent to the server; how close things stand is kept in the browser.

## Scanners and Printers

`/setup/this-computer?view=network` (`web/src/modules/setup/network`). In the Windows app each computer has its own printers and its scanner (File > Printer, Setup > Imaging > Scanning). Here the practice has
one list of both, in [this form](../parity.md#the-list-of-scanners-and-printers-g10), and the [web server](../web-server.md#scanners-and-printers-in-the-network) scans and prints with them.

| | Rule |
|---|---|
| Who | `Setup` sees and changes the list, `PrinterSetup` the simple view |
| An older server | Without the feature `NetworkScannersAndPrinters` on `/preferences` in `getCapabilities` the page says that the list comes with a later version, and asks for nothing |
| A scanner | Name and address. **Test** asks it what it offers. With `https` it has to be tested before it is saved, as the mark of its certificate is kept with it; another address loses the mark, and another certificate than before is said |
| A printer | Name, and which printer of the server's print system it is, with its state. When the print system can't be asked, its name is typed |
| The order | As people see them. Rows are dragged, or moved with Alt and the arrow keys |
| Saving | The change goes into the list as it is at that moment, so what a colleague has added stays. When the same entry was changed meanwhile, nothing is saved, and the page says so. Members of an entry that the page doesn't know stay |
| One printer for all papers | The simple interface of `FormPrinterSetup` (`EasyHidePrinters`), for the computers of the Windows app. Turned on, it deletes each computer's choices, which is asked first |

**Operations:** `getCapabilities`, `listPreferences`, `savePreferences`, `useSimplePrinterSetup`; of the web server `POST /app/scanners/test` and `GET /app/printers/queues`.

Tried against made-up answers only.

## Still to come

| What | It needs |
|---|---|
| A name for the computer, and whether many people use it | [Workstations with a name](../web-server.md) in the web server |
| Which printer for which paper at this computer, and which scanners it offers first (`FirstFor`) | A name for the computer, as above |
| Scanning documents: the scanner's options or one's own, both sides, grayscale, resolution, quality (`FormImagingSetup`) | They are for a scanner at the computer, which a browser does not reach; the web app scans with the scanners in the network. The default pixel windowing of the same window is the practice's: Setup > Preferences > Imaging |
| The camera and its picture, as far as a browser can set them | The page that takes photos |
| The X-ray sensor, and pairing its helper | The [helper](../helper.md) |
