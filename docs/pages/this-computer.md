# This computer (`this-computer`)

**Address** `/setup/this-computer` · **size** M · **phase** 4 · [parity.md](../parity.md#setup)

The windows are `FormPrinterSetup`, `FormPrinterEdit`, `FormImagingSetup`, `FormCameraSettings`, `FrmCameraSettingsControls` and
`FrmCaptureSettings`, read at [OpenPMS-Dental](https://github.com/Marysville-Dental-Center/OpenPMS-Dental) `08423b383`.

**Status.** 2027-01-01. A first part: how close things stand, how the server knows the computer, and what the browser does by itself with
printers and images.

**Permission:** none. Nothing is sent to the server; how close things stand is kept in the browser.

## Still to come

| What | It needs |
|---|---|
| A name for the computer, and whether many people use it | [Workstations with a name](../web-server.md) in the web server |
| Which printer for which paper, or one for all of them (the simple view of `FormPrinterSetup`, `EasyHidePrinters`), and which scanners it offers first | The [list of scanners and printers](../parity.md#the-list-of-scanners-and-printers-g10) |
| Scanning documents: the scanner's options or one's own, both sides, grayscale, resolution, quality (`FormImagingSetup`) | They are for a scanner at the computer, which a browser does not reach; the web app scans with the scanners in the network. The default pixel windowing of the same window is the practice's: Setup > Preferences > Imaging |
| The camera and its picture, as far as a browser can set them | The page that takes photos |
| The X-ray sensor, and pairing its helper | The [helper](../helper.md) |
