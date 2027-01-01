# Scan, and a folder that is watched (`image-import`)

Two ways by which a new image comes without anybody choosing a file: **Scan**, from a scanner in the network, and **Import Automatically**, from a folder. Part of [new images](image-import.md), whose rules hold here too.

**Status.** 2027-01-01. Decided by the owner. Both are built: **Scan** (`web/src/modules/imaging/scan`) and **Import Automatically** (`web/src/modules/imaging/watching`). The Windows app was read at `87620d5e0d`, version 1.0.4 (`ControlImages.cs`, `ControlImages.Scan.cs`, `ControlImages.ImportFolder.cs`, `FolderImport.cs`).
Scan was tried against made-up scanners only, never with a real one.
A page that was turned was looked at after it was filed: it is turned in Imaging, large, in the small picture that the page makes of it, and on paper. **Import Automatically** was tried in Chrome with a folder of the same computer.

## Scan

### What the window does, and what comes in its place

| In the Windows app | In the web app |
|---|---|
| Four buttons: Document, Multi-page, Radiograph, Photo | One button, **Scan**, for one page or many. How many are filed decides: one page stays the picture that the scanner gave, also when it is turned (its turn stands in the record); several become one PDF. It is filed as a **document**, unless somebody chooses **radiograph** or **photo** in the panel: for an old film, or a photo laid on the glass. Those take one page |
| The scanner's own window, or the settings kept for this computer: source, resolution, grayscale, both sides, quality | A panel: scanner, glass or feeder, both sides, color, resolution, paper size. Only what the scanner says that it can do is offered |
| The pages are seen after they are saved | They are seen as they come. One turns a page, leaves one out, changes the order, adds more, and then files them |
| The patient and the category are those at the press of Scan. When another patient was chosen meanwhile, a message says to whom it went | The same. The panel names the patient all the time |
| Item Info opens afterwards; Cancel there deletes the scan | Category and description stand in the panel, before anything is filed. So there is nothing to delete |
| One page is put on the clipboard too | No. **Copy** does it when somebody wants it |
| A page that couldn't be saved is kept in a file until the program closes, and the message names it | The pages stay in the web server's memory, and **File** can be pressed again |

**Permission:** `ImageCreate`, before the paper is drawn in and again at the filing.

### What a scanner in the network gives

Each speaks eSCL (AirScan); there is no driver. It tells its sources (glass, feeder, both sides or not), colors (black and white, gray, color) and resolutions. Each page comes as a JPEG. It says when the feeder is empty, when paper is
jammed, when its cover is open, when it wants a sign-in (then it isn't supported), or when it is busy. It doesn't tell who stands beside it, how many sheets lie in it, or that it drew in two at once.

### What the page needs

- **From the web server:** everything for documents is there: `GET /app/scanners`, `GET /app/scanners/{Id}`, `POST /app/scanners/{Id}/scan`, `GET /app/scans/{ScanId}` and its pages, `stop`, `file`, `DELETE`, and the event `scan`.
- **With `file`:** `ImgType` and the turn of a single page, as [web-server.md](../web-server.md#scanners-and-printers-in-the-network) has them.
- **From Setup:** the list of scanners (G10). Without one the panel says that there is none yet, and that **Import** takes what was scanned in another way.

### The panel

1. **Scan** opens it: category (the chosen one, as with [new images](image-import.md#what-a-new-item-gets)), type, description, and the scanner. The first scanner is the one that Setup has for this computer. At first: feeder, one side, gray,
   200 dots per inch, letter; or what the scanner has that comes closest. What one chose last stays until one signs out.
2. **Start** draws the pages in; each shows as it comes. Meanwhile **Stop**. Afterwards the scanner stands in one line, with **Change** and **Scan more**.
3. Each page: a click shows it large, **Move up**, **Move down**, **Turn** (90 degrees to the right), **Leave out** and **Take in**.
4. **File 7 pages** files them. The panel closes, and the new item is chosen, unless somebody has chosen another one meanwhile. **Throw away** asks first.

How far the scanner is comes by the event `scan`; while it runs, the page also asks every 2 seconds, should the stream be interrupted. When the web server doesn't answer, the panel says so; the frame does too, but only of what other people change.

### What can be lost, and how not

| What may happen | What then |
|---|---|
| A jam, an open cover, no answer in the middle | The pages that came stay. The panel says why it stopped and goes on with **Scan more** |
| Two sheets drawn in at once, or a side left out | No scanner tells it. The panel shows the number of pages, large, above their pictures, asks whether it fits the paper, and **File** repeats it: "File 7 pages" |
| Somebody leaves with pages that aren't filed | They are asked first. After leaving, the pages are gone; the paper is still there |
| There are pages of this session from before, as after the page was loaded anew, or in another window | **Start** says so, and **Show them here** shows them, with the word that one looks whose they are. Without that no new ones are drawn in |
| The session ends, or somebody else signs in | The pages are gone at once, as nobody may file what another has scanned. So the panel says that they aren't filed yet |
| Nobody touches it for 15 minutes | The same. The panel says so after 10, and **Keep them** keeps them |
| The answer to **File** is lost | Nothing can be changed then, and **File 7 pages again** sends the same: the web server knows the scan and never makes two documents of it |
| Another patient is chosen during the scan | It stays with the one for whom it was begun; the panel closes only after the question. What is being filed goes to its end, and a word says to whom it went |
| The scanner is at work for another person | It says so before any paper is drawn in |
| The wrong person's papers lie in the feeder | Nobody can know it but who looks at the pages. Therefore they are seen before they are filed |

## Import Automatically

### How it goes

The arrow at **Import** > **Import Automatically...** opens a card above the images. **Choose folder...** opens the browser's own window; **Start** begins. From then on each new file goes to the patient who stands in the card: into the next empty slot of the mount that
was open, beside its slots when none is left, or as a single image into the category that was chosen. In a slot it lies as the slot turns what is taken into it and gets its teeth. The image shows, unless somebody has chosen another one meanwhile. The card counts what was imported, says where the last one went, and lists what is still in the folder,
with the reason. **Stop** ends it; another **Start** needs no new choice of the folder. Opening an image large leaves the page and ends it too.

Each file is given with `uploadDocumentFile` and recorded with `fileCapture`, in the background: it is no use of the page. Each has its own `FileKey` and `CaptureKey`, which stay the same with every try, so that a file is stored once however often it is sent.

### What the window in the Windows app does

It shows a folder, filled in with the practice's (`AutoImportFolder`), with **Change**, **Go To**, **Start** and **Close**. After **Start** each file that is **new** in the folder becomes an image of the patient for whom it was pressed: in the
next free slot of the open mount, then beside the mount, or as a single image. Those that lay there before are left alone. It waits until the other program has finished writing. The file is deleted from the folder once it is stored. It ends when
another patient is chosen, when one leaves Imaging or signs out, and after an error, and names the files that are still in the folder.

### Who could watch the folder

| Who | For | Against |
|---|---|---|
| **The page, in Chrome and Edge** | Nothing to install. The person chooses the folder, so the page sees no other. It knows patient, mount and slot | Not in Firefox and Safari, nor on tablets. Only while the page is open. The browser asks for leave |
| The helper | Any browser; it runs already where there is a sensor | One more thing that reads files on a computer. It would need a list of folders that it may read |
| The web server | Nothing on the computers | It would need a way into the practice's folders, and can't know for which patient a file is |

It is the page, as [design.md](../design.md#93-a-folder-that-is-watched) has it.

### Which folder, and who may set it

- **Only one that the person has chosen in the browser's own window,** for this time. A page can't open a folder by its path. So `AutoImportFolder` can't be used; it is shown as words beside the button: "The practice's folder: S:\Camera".
- **Who may change those words:** who has `Setup`, in Setup. In the Windows app anybody may set it as long as it is empty, by answering "Set as default?". The page doesn't ask that.
- **Chosen once after each sign-in,** and then it stays until one signs out, also for the next patient. Nothing of it is kept in the browser after that.
- **Not a folder in which other things arrive,** such as Downloads or the desktop: every new file there would go to the patient. The panel says so before the choice, and after it names the folder and how many files lie in it already. Folders in it aren't looked at.
- **Pictures, X-rays and PDFs only,** by their first bytes. Anything else stays in the folder and is named. The Windows app takes any file.

### What can be lost, and how not

| What may happen | What then |
|---|---|
| The image goes to the wrong patient | The patient is fixed at **Start** and stands in the panel all the time. Another patient ends it; it never goes on for the next one by itself |
| The file is read while it is still being written | It is taken only when its size and time have stayed the same for a second, and it can be read whole |
| It is deleted before it is stored | It is deleted only after the server has confirmed that it is stored: the API has given the number of its document. And only if its size and time are still those that were read. If another image has been written under the same name meanwhile, that one is a new file |
| No answer comes | The same goes again by itself, with the same keys, until the server says yes or no, and the card says so. It can't be stored twice. Who stops it before that reads that the file may have been imported, or not |
| The server says no | It ends, as in the Windows app, says why, and names the files that are still in the folder |
| It is stored but can't be deleted | The panel says so with its name. It isn't taken again in this run; a later run leaves it alone, as it lay there before |
| Two computers watch the same folder | Both would take the same image, perhaps for two patients. A page can't see the other one. In the Windows app it is the same. The panel says that each computer needs a folder of its own. **Open:** whether the web server should keep a list of who is watching, by the folder's name |
| The page sleeps, as another program covers it | The browser tells the page of a new file at once all the same (`FileSystemObserver`). Where it doesn't, as perhaps with a folder on a server, the page looks by itself: every 2 seconds, and once a minute while it has been covered for longer |
| The session ends because nobody uses the page | Files that come aren't use of the page. It ends, as it does for everybody; what comes after that stays in the folder. At the next sign-in nothing starts by itself |
| The page is closed, or the computer fails | What wasn't stored is still in the folder. What was given and not recorded goes as [new images](image-import.md) says |

### What was tried

In Chrome 161 on Linux, on 2027-01-01, with a folder of the same computer and invented files:

1. **Deleting:** the browser asked once, "Save changes to Camera?". After that files went without another question, also while the page was covered, and after the page was loaded anew and the folder given again.
2. **How soon:** while another tab had covered the page for 7 minutes, it knew of a new file within a second. Its own clock ran once a minute by then.
3. **The whole way:** a picture that came into the folder was in its slot and gone from the folder within seconds. A text file and what lay there before stayed.

**Not tried:** a folder on a server in the network; Edge; Windows; the browser's window for choosing a folder, as the browser ran without a screen and got the folder another way.

## Decided by whom

By the owner, on 2027-01-01:

1. **One button for scanning.** One page stays a picture, several become a PDF. It is filed as a document, unless staff choose another kind in the panel: document, radiograph or photo.
   The Windows app is to get the same one button ([features.tsv](../inventory/features.tsv)).
2. **Import Automatically: the folder is chosen once after each sign-in.**
3. **A file is deleted from that folder only after the server has confirmed that it is stored.**

Before that: no driver for scanners on USB (2026-12-31), and what [new images](image-import.md#decided-so-that-no-image-gets-into-another-chart) and [design.md](../design.md#94-scanning-documents) say.

## Related

[image-import.md](image-import.md) · [images.md](images.md) · [../web-server.md](../web-server.md#scanners-and-printers-in-the-network) · [../design.md](../design.md#9-files-and-images) · [../parity.md](../parity.md#the-list-of-scanners-and-printers-g10)
