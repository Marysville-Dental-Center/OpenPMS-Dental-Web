# Image viewer

**What this is.** How the page shows X-rays at their full depth: what the component `web/src/ui/image-viewer` takes and does, which rules of the Windows
app it follows, in which form the web server should send pixels, and how all this was tried and measured.

**Status.** 2027-01-01. The component is built and tried in Chromium without a graphics card. [Imaging](pages/viewer.md) uses it. `crates/pixels` makes the form
below of a DICOM file, a PNG or a JPEG, and the web server sends it.

## The component

`ImageViewer` shows one gray image.

| Given to it | What it is |
|---|---|
| `image` | Width, height, samples (8 or 16 bits), bits stored (8 to 16), positive or negative, DICOM or another picture, size of a pixel if known |
| `label` | What the image is, in words, for who doesn't see it |
| `settings` | What is stored with the image: the window (`min`, `max`), the filters, the turn in degrees, flipped or not, the crop |
| `onWindow` | Is told each change of brightness and contrast. While somebody drags with the right button, `isSettled` is false; it is true at the end, and only then the page saves |
| `turning` | What the buttons Flip, -90, +90, 180 and Crop do. The page saves it and then gives other `settings`; the viewer itself turns nothing. `whyNoCrop`: why this image isn't cropped |
| `readOnlyReason` | If given, the image can't be changed, and its buttons say this, for example which permission is needed |
| `isPlain` | Without the buttons above the image, for a small place. Mouse and keys do the same |

- **Zoom, pan and the measured line** belong to the viewer and aren't stored. They stay when the small first picture is replaced by the full one. For another X-ray
  the page gives another `key`.
- **Turned or cropped anew** it shows whole again, as in the Windows app. Flipped, it stays in its place.
- **Crop:** only the part shows, in the middle, and nothing of the rest. Its place and size are those of the Windows app: the center, from the center of the turned image to the right and up. `onCrop` gets two corners, measured to the
  right and **down**.
- **Keys**, when the image has the focus: `+`, `-`, `Home` (whole image), `Shift` with an arrow (move). While measuring or cropping: arrows, `Shift` with an arrow for ten
  pixels, `Enter` for each end, `Esc`. Left and Right alone are left to the page, as they go to the next image of a mount in the Windows app.
- **Mouse:** wheel, dragging, and dragging with the right button for contrast (sideways) and brightness (up and down). **Fingers:** one moves, two zoom.
- **Sliders** are the page's: [Enhance](pages/viewer.md) has them beside the image, and the trial two of its own.
- **Colors** on a picture and beside it (ground, chosen, a drawn line) are in `ImageViewer.module.css`, and whoever shows pictures takes them from there by `onPicture`.
- **100%** is one pixel of the image on one pixel of the screen, and then nothing is mixed, unless the image is turned by another angle than a quarter.
- **It says in words** when WebGL 2 is missing, when the graphics card was reset (the image comes back by itself), when an image is too large for the device or
  isn't complete.
- **A length** is given in the unit of the scale. Without a scale it says "pixels", and the line under the image says "scale not known". The page says whose scale it is (`scaleWords`, "the image's scale"), and that stands beside each length. `spacingOfScale` reads the
  scale as the Windows app stores it.

**The magnifier and the spotlight** (`aids`, in `aids.ts` and `PointerAids.tsx`): the page says which are on and has their keys; the viewer draws them at the pointer. The magnifier is drawn anew from the full picture, so it shows more and not only
larger. The spotlight spreads what it shows so that the darkest and the lightest percent reach black and white. Only what is picture counts for that; the Windows app counts the ground beside it too.

`ZoomView` is for pictures in color: the same buttons, keys, wheel and fingers, turns and crops, without WebGL. It gets the picture as SVG, as it was taken, and lays it. What it doesn't have it says: `whyNoMeasure` is the reason at the button Measure, and `onRightDrag` hears that somebody dragged with the right button, which changes nothing here. What both do on the screen is in `useStage.ts`, their buttons in
`Controls.tsx`.

**Draw** (`draw`, for both viewers, in `useHand.ts`): the page gives the tool in use and its bar. The viewer tells the tool where mouse, pen, finger or keys are, in pixels of the picture and never outside of it, and shows the cross for the keys. A second
finger ends what was begun and zooms, the middle button moves the picture, and a double click opens nothing meanwhile. While Draw is open its bar stands in place of the other buttons.

**What is stored as drawn** isn't the viewer's: the page gives it as SVG in the pixels of the picture (`drawn`, for `ImageViewer` and `ZoomView`), and the viewer lays it over the picture, with the same turn, flip, crop and zoom. The magnifier
shows the picture without it.

## The same gray as in the Windows app

The rules are in `window.ts`, each with the file and function it comes from. In short:

| Image | Rule |
|---|---|
| DICOM, more than 8 bits | The window is on a scale of 0 to 255, whatever the depth. A stored value above 255 is on the older scale of 0 to 4095 and is divided by 16. An upper end of 0 means "never set": the full range |
| DICOM, 8 bits | Cut at the window, but not stretched. If the 8 bits stand in 16-bit words, it is stretched |
| PNG, JPEG | Stretched. A value above 255 counts as 255. The two ends of the window are black and white themselves |
| PNG with 16 bits | The Windows app opens it at 8 bits. Here each value is divided by 257 and rounded. Tried on Windows with a made-up file: the same, or one step of 255 beside it where two grays meet, never more; a narrow window then stretches that step |
| Halves | Rounded to the even neighbor |
| Negative (MONOCHROME1) | Shown as it is stored, as in the Windows app, and the line under the image says "stored as a negative". Whether such an image is to be turned into a positive is still to be decided, for both apps together |

The Windows app counts in 32-bit floats, the graphics card here in whole numbers, as a division of floats may come out differently on another card. Both give the same
for every window and every sample of 8 to 16 bits: all 1.43 billion pairs were compared once, by a small program that isn't kept; the tests repeat it for some windows.

## The first window

A DICOM file says nothing of brightness and contrast that the practice's programs use. So each such image gets a first window, worked out from its own grays (`firstWindow.ts`), after the Windows app:

1. Of 9 to 12 bits the points of each gray are counted, on the scale of 12 bits. The gray with the most points is left out when it is the black around the teeth, close to the end of the scale.
2. From the gray with the most points of what is left it goes down, and up, to the first that fewer than 150 points have. Those are the two ends. With fewer bits it steps over the grays that no point can have.
3. Of 8 bits, of more than 12, and where the two ends would be less than 20 apart on the scale of 0 to 255, as with a small image, all grays show.
4. Of a negative `min` is the darker end too, and its black may be at the upper end.

Who has the image first gives it (`prepareDocumentImage`), and the API keeps it only where there is none yet: after a file came by the patient's folder, after an import, or else when somebody opens the image.
Nobody waits for it. When it can't be given, all grays show, and the next who opens the image tries again.

## The same filters

`filters.ts` has them, after `ImageAdjust.cs` of the Windows app: the same order, the same rounding, and 32-bit floats where that has them.

| | Of DICOM | Of a PNG or JPEG |
|---|---|---|
| Smooth (the middle one of 9 or 25 points), then sharpen | On the samples at their full depth, before the window | On the 8-bit picture after the window; sharpen after auto contrast |
| Auto contrast (the grays spread anew in each of 8 x 8 tiles) | After the window | After the window and smooth |
| Gamma and invert | Last | Last |

- **Gamma and invert** are a table of 256 grays, which the graphics card looks up. So they follow a slider at once, as the window does.
- **The others** look at the points around each point. A worker (`filterWorker.ts`) calculates them, so that the page answers meanwhile. Of what a moving slider asks for only
  the last is done. Until a result is there the picture from before stays, and the line under the image says "filters on their way". When an image opens, nothing of it shows before its
  filters are in it. A moved window of a DICOM image needs no new smoothing and sharpening.
- **The page's security policy** lets a worker begin only at an address for which the page's own code vouches (Trusted Types). `useFiltered.ts` vouches for this one file and no
  other. Where a worker can't begin, the page calculates by itself.

`trial/asWindowsApp.mjs` has the Windows app's lines a second time, with its own sorting and loops. The tests compare both with each depth and kind of image, and `proof.mjs` at full size.

**Where the two apps can still differ:** between 100% and other sizes. There the Windows app mixes neighboring pixels with its own method (GDI+), this viewer with that
of the graphics card. The grays that are mixed are the same.

## What the web server should send

`crates/pixels` writes it, `pixelForm.ts` reads it. The address stands in [web-server.md](web-server.md#pictures). One answer for one image, `application/octet-stream`, never kept
(`Cache-Control: no-store`). All numbers are little-endian.

| Byte | Holds |
|---|---|
| 0 | `OPX1`, the name of the form and its version |
| 4, 8 | Width and height, 32 bits each |
| 12 | Bits allocated: 8 or 16 |
| 13 | Bits stored: 8 to 16 |
| 14 | 1 MONOCHROME1, 2 MONOCHROME2 |
| 15 | 0 DICOM, 1 another picture |
| 16 | Packing: 0 as they are, 1 packed |
| 17 to 19 | 0 |
| 20, 24 | Width and height of a pixel in millimeters, as 32-bit floats; 0 if not known |
| 28 to 31 | 0 |
| 32 | The samples, row by row from the top left |

- **Packed** means: each sample less the one left of it (in the first column, the sample itself), cut to 8 or 16 bits; of 16-bit samples first all lower bytes, then
  all upper ones.
- **Compressed** by `Content-Encoding`: gzip at its fastest level, where the browser takes it. The browser undoes it beside the page's work.
- **The web server has done before:** bits that don't belong to a sample are cleared; signed values are moved up by half their range; fewer than 8 bits are moved up to 8;
  the byte that fills up an odd length is dropped; color DICOM becomes gray as in the Windows app, and of several frames the first is taken. Other depths stay as they
  are, the viewer knows 9 to 16.
- **Not in this form:** a PNG or JPEG in color or partly see-through. `crates/pixels` says so, and the browser can show the file itself.
- **Refused with a reason:** a file that is damaged, cut off or larger than 8192 x 8192 points, and a DICOM file compressed in a way that the Windows app doesn't open
  (JPEG Lossless, JPEG-LS, JPEG 2000). Nothing that is missing from a JPEG is filled up with gray.
- **The size of a pixel** that a PNG or JPEG names is mostly that of a screen, so 0 is sent.
- **No name, number or date** is in it. Window, turn, flip and scale are values of the document and its drawings and come with them from the API.
- **The size of a pixel** in a DICOM file is measured at the sensor, not at the tooth. The Windows app doesn't use it for measuring, only the scale that somebody has
  set. The page should do the same and show a length from the file only with a word about it.

**Sizes in KB.** The made-up images are smooth and compress far too well, so made-up noise of about one gray of 256 was added for the second number. A real X-ray will be
nearer to that one, but none was measured.

| Image | Not compressed | gzip, not packed | Packed, gzip |
|---|---|---|---|
| Intraoral, 901 x 1201, 8 bit | 1,057 | 90 / 447 | 89 / 369 |
| Intraoral, 1300 x 1800, 12 bit | 4,570 | 588 / 2,838 | 390 / 2,218 |
| The same as a negative | 4,570 | 587 / 2,837 | 392 / 2,218 |
| The same, 14 bit | 4,570 | 1,137 / 3,654 | 401 / 2,751 |
| The same, 16 bit | 4,570 | 2,002 / 4,106 | 422 / 3,059 |
| The same, 16 bit, as a negative | 4,570 | 2,002 / 4,106 | 423 / 3,058 |
| Panoramic, 3000 x 1500, 16 bit | 8,789 | 3,527 / 8,033 | 752 / 5,872 |
| PNG, 1300 x 1800, 8 bit | 2,285 | 155 / 941 | 154 / 778 |
| PNG, 1300 x 1800, 16 bit | 4,570 | 2,002 / 4,106 | 422 / 3,059 |
| JPEG, 901 x 1201, 8 bit | 1,057 | 90 / 447 | 89 / 369 |

gzip is at level 1. With noise, compressing took 8 to 100 ms. Brotli and higher levels of gzip save at most a tenth more
and take longer. A PNG with 16 bits would be about as small, but browsers hand out only 8 of its bits, so the page would need a reader of its own.

JPEGs and 8-bit PNGs could also go to the browser as they are. Then the browser's reader decides the last gray of a JPEG, and not the same one for all.

## Trying and measuring

```sh
python3 tools/xray_samples.py <folder>
PLAYWRIGHT=<folder of playwright-core>/index.mjs node web/src/ui/image-viewer/trial/proof.mjs <folder>
```

The first makes ten images: 8, 12, 14 and 16 bits, positive and negative, DICOM, PNG and JPEG. The second builds the page in `trial/`, serves it with the security policy of
[design.md](design.md#15-security), and opens it in headless Chromium. `node web/src/ui/image-viewer/trial/serve.mjs <folder>` only serves it, to look at. Playwright lies
outside the repository.

**The same picture.** `proof.mjs` has the Windows app's formulas a second time, with its floats and steps, and compares each point of what the graphics side made: 10 images,
11 windows and 4 sets of filters each, 346 million points. **The largest difference is 0.** There was no Windows app to compare with: its lines were read and written anew. With the rounding of halves taken out of the drawing on purpose, it finds differences of 1. On the screen at 100%,
with 1, 1.5 and 2 pixels to one, turned by quarters, flipped and cropped, the difference is 0 too.

**Filters** all at once (smooth high, sharpen, auto contrast), on the same computer: 0.35 to 0.6 seconds for an intraoral image, 0.7 for a panoramic one. They were measured on the page's
side and not in the worker.

**Fast.** Drawn in software by the processor (SwiftShader), on a busy computer: the worst case. Milliseconds, the middle of 5 runs.

| | Intraoral, 1300 x 1800, 16 bit | Panoramic, 3000 x 1500, 16 bit |
|---|---|---|
| From the request to the drawn image, web server on the same computer | 113 | 206 |
| of this: fetch and decompress / undo the packing / to the graphics side and drawn | 25 / 11 / 76 | 38 / 22 / 95 |
| One change of the window, with the slowest of 60 | 33 (58) | 51 (95) |
| Frames a second while the slider is dragged, 1280 x 900 | 47 | 34 |
| The same in the size of a tablet, 1180 x 820 with 2 pixels to one | 34 | 23 |
| Its textures in graphics memory | 7.4 MB | 14.3 MB |
| Growth of the browser's graphics process, all included | 26 MB | 35 MB |

**Not tried:** a real graphics card, a real tablet, Firefox, Safari, a slow network, a real X-ray, and the Windows app itself beside it. Its formulas were compared, not its screen,
but for one thing: how it opens a 16-bit PNG was tried with a made-up file (above).

**Without WebGL 2** the same rule in plain JavaScript took 39 ms for the intraoral image and 51 ms for the panoramic one. So a second way to draw without the web server's help is possible, if
devices without WebGL 2 turn up.

## Related

[design.md](design.md#9-files-and-images) · [obstacles.md](obstacles.md#5-x-rays-quality-size-speed) · [decisions.md](decisions.md#13-x-rays)
