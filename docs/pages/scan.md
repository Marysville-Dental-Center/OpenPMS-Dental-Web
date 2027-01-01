# Scan, and a folder that is watched (`image-import`)

Two ways by which a new image comes without anybody choosing a file: **Scan**, from a scanner in the network, and **Import Automatically**, from a folder. Part of [new images](image-import.md), whose rules hold here too.

**Status.** 2027-01-01. A proposal for both pages; neither is built. The Windows app was read at `87620d5e0d`, version 1.0.4 (`ControlImages.cs`, `ControlImages.Scan.cs`, `ControlImages.ImportFolder.cs`, `FolderImport.cs`).
For **Scan** the web server's part is built ([web-server.md](../web-server.md#scanners-and-printers-in-the-network)) and was tried against a made-up scanner only. For **Import Automatically** nothing is built, and no browser was tried with a folder.

## Scan

### What the window does, and what comes in its place

| In the Windows app | In the web app |
|---|---|
| Four buttons: Document, Multi-page, Radiograph, Photo | One button, **Scan**, and one kind of scan. How many pages came decides: one page that isn't turned stays a picture, more become one PDF |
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
- **Missing there, if it is wanted:** the kind. Everything is filed as `Document`. For an old film or a photo laid on the glass the request `file` would need `ImgType`; until then it can be changed in the item's details.
- **From Setup:** the list of scanners (G10). Without one the button says that there is no scanner yet, and where it is set up.

### What can be lost, and how not

| What may happen | What then |
|---|---|
| A jam, an open cover, no answer in the middle | The pages that came stay. The panel says why it stopped and goes on with **Scan more** |
| Two sheets drawn in at once, or a side left out | No scanner tells it. The panel shows the number of pages, large, beside their pictures, and **File** repeats it: "File 7 pages" |
| Somebody leaves with pages that aren't filed | They are asked first. After leaving, the pages are gone; the paper is still there |
| The session ends, or somebody else signs in | The pages are gone at once, as nobody may file what another has scanned. So the panel says that they aren't filed yet |
| Nobody touches it for 15 minutes | The same. The panel says so after 10 |
| The answer to **File** is lost | It can be pressed again: the web server knows the scan and never makes two documents of it |
| Another patient is chosen during the scan | It stays with the one for whom it was begun; the panel closes only after the question |
| The scanner is at work for another person | It says so before any paper is drawn in |
| The wrong person's papers lie in the feeder | Nobody can know it but who looks at the pages. Therefore they are seen before they are filed |

## Import Automatically

### What the window does

It shows a folder, filled in with the practice's (`AutoImportFolder`), with **Change**, **Go To**, **Start** and **Close**. After **Start** each file that is **new** in the folder becomes an image of the patient for whom it was pressed: in the
next free slot of the open mount, then beside the mount, or as a single image. Those that lay there before are left alone. It waits until the other program has finished writing. The file is deleted from the folder once it is stored. It ends when
another patient is chosen, when one leaves Imaging or signs out, and after an error, and names the files that are still in the folder.

### Who could watch the folder

| Who | For | Against |
|---|---|---|
| **The page, in Chrome and Edge** | Nothing to install. The person chooses the folder, so the page sees no other. It knows patient, mount and slot | Not in Firefox and Safari, nor on tablets. Only while the page is open. The browser asks for leave |
| The helper | Any browser; it runs already where there is a sensor | One more thing that reads files on a computer. It would need a list of folders that it may read |
| The web server | Nothing on the computers | It would need a way into the practice's folders, and can't know for which patient a file is |

Proposed: the page, as [design.md](../design.md#93-a-folder-that-is-watched) has it.

### Which folder, and who may set it

- **Only one that the person has chosen in the browser's own window,** for this time. A page can't open a folder by its path. So `AutoImportFolder` can't be used; it is shown as words beside the button: "The practice's folder: S:\Camera".
- **Who may change those words:** who has `Setup`, in Setup. In the Windows app anybody may set it as long as it is empty, by answering "Set as default?". The page doesn't ask that.
- **Nothing of it is kept in the browser.** It is chosen anew after each sign-in. That is one press a day more than in the Windows app.
- **Not a folder in which other things arrive,** such as Downloads or the desktop: every new file there would go to the patient. The panel says so before the choice, and after it names the folder and how many files lie in it already. Folders in it aren't looked at.
- **Pictures, X-rays and PDFs only,** by their first bytes. Anything else stays in the folder and is named. The Windows app takes any file.

### What can be lost, and how not

| What may happen | What then |
|---|---|
| The image goes to the wrong patient | The patient is fixed at **Start** and stands in the panel all the time. Another patient ends it; it never goes on for the next one by itself |
| The file is read while it is still being written | It is taken only when its size and time have stayed the same for a second, and it can be read whole |
| It is deleted before it is stored | It is deleted only after the API has given the number of its document, and only if its size and time are still those that were read. If another image has been written under the same name meanwhile, that one is a new file |
| Nobody knows whether it was stored | It stays in the folder, is never sent again by itself, and the panel says to look in the list |
| It is stored but can't be deleted | The panel says so with its name. It isn't taken again in this run; a later run leaves it alone, as it lay there before |
| Two computers watch the same folder | Both would take the same image, perhaps for two patients. A page can't see the other one. In the Windows app it is the same. The panel says that each computer needs a folder of its own. **Open:** whether the web server should keep a list of who is watching, by the folder's name |
| The page sleeps, as another program covers it | The browser may let a page that nobody sees look only once a minute. Files come later then, but none is lost. **To be tried** |
| The session ends because nobody uses the page | Files that come aren't use of the page. It ends, as it does for everybody; what comes after that stays in the folder. At the next sign-in nothing starts by itself |
| The page is closed, or the computer fails | What wasn't stored is still in the folder. What was given and not recorded goes as [new images](image-import.md) says |

### To be tried before it is built

1. Does Chrome or Edge let the page delete files in a folder that a person chose, and how often does it ask for that?
2. Does it work with a folder on a server in the network, and not only on the computer itself?
3. How soon does a page hear of a new file while another program covers it?

If the answer to the first is no, the files stay, the panel counts them, and somebody empties the folder by hand.

## Decided by whom

Nothing of this page is decided yet beyond what [new images](image-import.md#decided-so-that-no-image-gets-into-another-chart) and [design.md](../design.md#94-scanning-documents) say already. Asked of the owner:

1. One **Scan** in place of four buttons, and everything filed as a document?
2. Import Automatically in the page, with the folder chosen anew after each sign-in?
3. May the page delete the files from the folder, as the Windows app does?

## Related

[image-import.md](image-import.md) · [images.md](images.md) · [../web-server.md](../web-server.md#scanners-and-printers-in-the-network) · [../design.md](../design.md#9-files-and-images) · [../parity.md](../parity.md#the-list-of-scanners-and-printers-g10)
