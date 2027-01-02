# What the page and the web server say to each other

**What this is.** The contract between the page in the browser and the web server: addresses, session, errors, live changes, and what the page is given at
the start. Both sides are built against this page. Why it is so: [design.md](design.md#2-architecture).

**Status.** 2026-12-31, first version. Built so far: everything but `version`, workstations with a name, and of the [scanners and printers](#scanners-and-printers-in-the-network) the list. Who changes something here tells the other side first. What the page gets from the API itself stands in the
[API's specification](https://github.com/Marysville-Dental-Center/OpenPMS-Dental-API); its names and shapes are used as they are, and types are generated from it.

## Addresses

| Address | What |
|---|---|
| `/app/...` | The web server's own requests, below |
| `/api/v1/...` | Passed on to the API, if the operation is on the list and the person is signed in. Path, query, body and answer are the API's |
| `/assets/...`, other names with a dot | Files of the page |
| `/healthz` | Is it running |
| `/healthz/api` | Does the API answer too: 200 or 503, asked at most every 5 seconds |
| `/message-frame` | An empty page for the pictures that a formatted e-mail has on the web, with [a policy of its own](design.md#15-security). `GET` at just this address; nothing else has that policy |
| Everything else | The page. Its addresses ([ui.md](ui.md)) are its own matter |

**The list of operations** is `web/src/api/operations.txt`, one `operationId` in each line, in any place. Whoever needs a new one adds the line and runs `tools/api_types.py`,
which puts them in order and makes the types of the page and the web server's list. After joining with somebody else's new ones it is run once more, with `--same`. What isn't on it is answered with 404 `operation_not_allowed`.

**How long an answer may take:** 60 seconds, and 15 minutes with a file. What is done for all patients, plans or fees at once, such as joining two carriers or a check of the database, has as long as the Windows
app gives it, up to 30 minutes: `LONG` in `tools/api_types.py`, which writes it into the web server's list. Everything that isn't named there keeps the 60 seconds. The page sets no limit of its own. After ten
seconds it says beside the button that it still goes on.

**The computer that the person is at.** Some operations want its name (`ComputerName` of `takeClaimEditLock`, `keepClaimEditLock`, `giveBackClaimEditLock`,
`settleLegacyClaimSend`, `startCardTransaction` and `openFrontdeskKiosk`), which a browser doesn't know. The web server puts it in: "Web app 48213", a number
that it makes by chance for each session and that tells nothing. The page sends no name, and one that it sends is replaced. Which operations these are stands in `tools/api_types.py`,
which refuses an operation that names a computer until it is said there whose.

## Session

| Request | Body | Answer |
|---|---|---|
| `GET /app/session` | | 200 `Session`, or 401 `not_signed_in` |
| `GET /app/signin` | | 200: which ways in there are, `{ "Ways": ["Windows", "Form", "Trial"], "IsNameTyped": true, "Users": [], "HasSigners": true }`. `Trial` exists only in test builds, and only there are there `Users` until shared computers are built |
| `GET /app/signin/windows` | | 200 `Session`, or 401 when the browser has no Windows account to show; then the page shows the form. `?UserNum=3` after `several_users`. When to ask: below |
| `POST /app/signin` | `{ "UserName": "...", "Password": "..." }`, and `UserNum` after `several_users` | 200 `Session`, or why not: the table below |
| `POST /app/signin/trial` | `{ "UserNum": 3 }` | 200 `Session`. Test builds only |
| `POST /app/signout` | | 204 |
| `POST /app/active` | | 204. Somebody typed, clicked or touched. At most once a minute |

`Session`, which is also **what the page is given at the start**:

```json
{
  "SessionId": "f3c1...",
  "CsrfToken": "9a77...",
  "User": { "UserNum": 3, "UserName": "Fran Dummy" },
  "EndsAt": "2026-12-31T22:10:00Z",
  "IdleMinutes": 20,
  "Workstation": { "Name": "FRONT-1", "IsShared": false, "HasHelper": false },
  "CanHandOver": true,
  "InHand": false,
  "ReadingOnly": false,
  "Version": "0.1.0"
}
```

Then the page asks the API, through the web server: `getAuthMe` (rights), `getCapabilities` (time zone, what this API can do), `getReferenceData` (lists).

- **The password** of `POST /app/signin` is the one of the Windows account. The web server gives it to the practice's directory to be checked and to nobody else: never to the API, never
  into a log, an error text or a file. The server keeps it nowhere after the check.
- **When the page asks for the Windows account by itself:** only in a browser where that has worked before. The page keeps that as a mark in the browser; it says nothing about anybody.
  Otherwise it waits for a click on "Use this computer's Windows account". On a Windows computer that isn't set up for it, Chrome and Edge answer the question with a window of their
  own for name and password, which would stand before our form each time.
- A page on another site can't sign anybody in here: both ways need the header `Openpms-Csrf: signin`, as all others.
- The cookie is the browser's and the server's matter. Scripts can't read it, and the page never sees a token of the API.
- `Workstation.Name` is the computer's address until browsers have names of their own ([design.md](design.md#33-several-people-at-one-computer)). The security log and the list of sessions have it as `Web app 192.0.2.7`, so that each line says it came through the web app.
- `SessionId` is a number for this sign-in, not a secret. `CsrfToken` is a secret and stays in memory.

**With each request the page sends**

| Header | When |
|---|---|
| `Openpms-Session: <SessionId>` | Always, to `/app` and `/api` |
| `Openpms-Csrf: <CsrfToken>` | With everything but `GET` |
| `Idempotency-Key` | With each save: one for what goes out, kept until that save is answered |
| `If-Match`, `If-None-Match`, `Openpms-Screen` | As the API describes them |
| `Openpms-Background` | `true` when the page asks by itself, not because somebody did something: no activity. `reread` when somebody wants to see the same patient again, such as another day: activity, but no new opening in the audit trail |

Other headers are not passed on. Signing in needs `Openpms-Csrf: signin` and the browser's own `Sec-Fetch-Site: same-origin`.

**Why nobody is signed in**

| Status | `code` | What it means |
|---|---|---|
| 401 | `sign_in_failed` | Wrong name, wrong password, or an account that is linked to no user. It doesn't say which. Only a wrong password counts as an attempt |
| 401 | `no_windows_account` | The browser showed no Windows account, or one that is none of this practice |
| 401 | `clock_differs` | The ticket was refused because the clocks of computer and server differ by more than five minutes |
| 403 | `not_linked` | The Windows account is good, and no user of Open PMS belongs to it |
| 403 | `account_off`, `password_expired`, `account_locked` | The Windows account is switched off; its password must be changed in Windows first; Windows has locked it |
| 409 | `several_users`, with `Users` | The account has several users. The page lets one choose and asks again with `UserNum` |
| 423 | `locked_out`, with `Until` | Too many wrong passwords for this user, in any program of the practice |
| 429 | `too_many_tries`, with `Retry-After` | 20 wrong passwords from this computer, or 100 from all, within 5 minutes |
| 502 | `directory_unreachable` | The practice's directory gave no answer |

The API's own codes come through too: `directory_sign_in_off`, `service_account`.

## A second person

Somebody signs in beside the one who is signed in, for the signature of one save: a
dentist under a hygienist's note, whoever **Change User** names at a box for a signature. Why: [design.md, 3.3](design.md#33-several-people-at-one-computer).

| Request | Body | Answer |
|---|---|---|
| `GET /app/signin` | | As above, with `"HasSigners": true`. Without it the page asks nobody for a password |
| `POST /app/signers` | As `POST /app/signin` | 200 `{ "SignerId": "...", "User": { "UserNum": 2, "UserName": "Dr. Example" } }`, or why not: the table above |
| `POST /app/signers/trial` | `{ "UserNum": 2 }` | The same. Test builds only |
| `DELETE /app/signers/{SignerId}` | | 204, also when it has ended already. They don't sign after all |

- **Who it is** is checked as at the sign-in: the directory, the linked user, the same count of wrong passwords. For the password the same holds: it goes to the directory and nowhere
  else, and is kept nowhere.
- **The cookie, the session and its `CsrfToken` stay as they are.** All three requests need the session and `Openpms-Csrf: <CsrfToken>`.
- The web server opens an API session for the second person from the same client, and keeps its token in memory, beside the session that asked. `SignerId` is a number for it, no secret:
  it is good only together with that session.
- **With the save** the page sends `Openpms-Sign-As: <SignerId>` for the first box and `Openpms-Sign-As-2: <SignerId>` for the second. The web server takes both away and sets
  `Openpms-Signer` and `Openpms-Signer2` with the token. From the page these two are never passed on. 403 `signer_ended` for a number that isn't there any more.
- **It ends** with the first answer that says the save is done; with `DELETE`; with the session it belongs to; and after 10 minutes. After a refusal it stays, so that the same person can
  save again. After `save_in_doubt` too: the same save with the same `Idempotency-Key` needs the same signer.
- **At most three for each session,** as one may be exchanged while two sign: 409 `too_many_signers`. Only what saves takes them: 400 `signer_not_taken` with anything that only reads.
- The security log has no line that they logged on: they sign, and the signature is there.

## In a patient's hands

**Hand to patient** gives the browser to a patient for one thing: to read a paper and sign it, to fill a form. From then on the web server answers nothing else, whatever page or program
asks with this browser's cookie. Why: [design.md, 3.6](design.md#36-in-a-patients-hands).

| Request | Body | Answer |
|---|---|---|
| `GET /app/session` | | `"CanHandOver": true`: this server can hold it so, and people can sign in with name and password, without which nobody would get it back. Otherwise the page doesn't offer it |
| `POST /app/hand` | `{ "Saves": [{ "Method": "POST", "Address": "/treatplans/4/Sign" }], "Reads": ["/documents/7/File"] }` | 200 `Session` with `"InHand": true`, `HandEndsAt` (as `EndsAt`) and `CanExtendHand`. 400 `not_to_hand_over` |
| `POST /app/hand/more` | | 200 `Session` with the later `HandEndsAt`. 409 `no_more_time`. For a patient who isn't through yet; the page offers it in the last two minutes, where `CanExtendHand` is true |

- **The addresses** are those after `/api/v1`, with their query, exactly as the page will ask them: one save, or up to five of which the patient does one, such as the options of a
  treatment; and at most 20 reads (`GET`). So it is these records and no others.
- **What can be handed over** is a list, and nothing else is: the saves `signTreatPlan`, `saveSheet` and `saveEForm`, and the reads `getDocumentFile` and `getPracticeFile`,
  each of which answers one file: the pictures of a paper. Its words the page has read before.
- **`Body` of a save** is what the save must have in its body, exactly so: `{ "Method": "POST", "Address": "/sheets/Save", "Body": { "SheetNum": 71 } }`. Of an object in it only the members that are
  named. `saveSheet` has its record there and not in its address, so it is handed over only with the number of a sheet that is there already. A new form is saved before it is handed over.
- **`InKiosk`** tells the API to hold a save to what a patient may do. The web server adds it to each `saveSheet`, and to `saveEForm` where `getCapabilities` lists the feature `UnfinishedForms`, which it
  asks when it is handed over. The page needn't send it.
- **What a patient may send** is a list for each save. With any other member the save is refused whole, 403 `in_hand`, and nothing of it is dropped or passed on:

  | Save | What it may have |
  |---|---|
  | `signTreatPlan` | `Patient` with `SignatureText`, `Strokes`, `BoxWidth` and `BoxHeight`; `ExpectedPatAmt`, `ExpectedKeyText`, `ClinicNum` |
  | `saveSheet` | `SheetNum`, an empty `Sheet`, `RequiredSkipped`, `InKiosk`, and `Fields`: each field of the sheet once, by its `SheetFieldNum`. Beside the number a field that the patient answers has `FieldValue` and `FontSize`, and their box has `Signature` (`Strokes`, `BoxWidth`, `BoxHeight`) |
  | `saveEForm` | `EFormNum`, `EForm` with `DateTimeSubmitted`, `IsMedicationNone`, and `Fields`: of those that were answered `EFormFieldNum` with `ValueString`, of their box with `Signature` as above |

- **Which fields are the patient's** the web server reads from the form itself when it is handed over (`getSheetWhole`, `getEFormWhole`): of a sheet `InputField`, `CheckBox` and `ComboBox`, of an eForm what one answers, unless it `IsLocked`; and to sign a `SigBox`
  that isn't for a provider. A form that can't be read isn't handed over.
- **The answer** to a sheet's save has of `Sheet` what its paper needs, and not what the staff notes beside it (`InternalNote`), nor `LaboratoryEmail`. The page keeps what it has read of those before.
- **An eForm** is handed over with `{ "EFormNum": 81 }` as the save's `Body`, by itself: one save and no `Reads`.
- **For another save to come onto the list** (`SAVES` in `crates/web-server/src/hand.rs`, such as a consent's):
  1. It saves one record that is there already. Its number is in the address, or in a member of the body that `Body` has to name.
  2. The API checks by the record that it is still open to a patient, and refuses one that is signed or taken back, whoever asks.
  3. The members that a patient may send are named, and no other one is taken. Where a member names a part of the record, such as a field, the web server knows which parts are the patient's.
  4. It is done once by its `Idempotency-Key`, or the version of the record (`If-Match`) refuses the second one.
  5. Its body is JSON and no file, and its answer has nothing beyond this record and nothing that is for the staff alone.
  6. It has a test through the whole server that another record, and each of those members, is refused.
- **What is answered in hand:** one of the saves, these reads, `GET /app/session`, `POST /app/active`, `POST /app/hand/more`, `GET` and `POST /app/signin`, and `POST /app/signout`. Everything else is 403 `in_hand`, also the live changes, in
  each tab. An open stream gets `session` with `{ "Is": "InHand" }` and ends.
- **The save goes alone:** without `Openpms-Screen`, as a screen is another read, and without a second person; whoever had signed in for a signature is signed out.
- **One save is done, and once,** when an answer says so (2xx). After that all of them are 403 `in_hand` too. Refused (such as 412 or 422), it can be sent again, changed or not. When no answer says what became of it
  (`save_in_doubt`, a 409, a 5xx), only the very same may go again, and none of the others: the same `Idempotency-Key` and the same content, which the API does once.
- **Nothing changes it or takes it back.** The page's **Give back** is `POST /app/signout`, and then the sign-in of somebody of the staff. If the server can't be reached at that moment, the
  session is still in hand, and ends by itself.
- **It ends** after the practice's time without use, which `POST /app/active` begins anew for one who reads long, and at `HandEndsAt`, 30 minutes after it
  was handed over, with `EndedReason` `InHand`. The patient can have 15 minutes more, twice, and never more than the session has. It gives nothing new to read or to save.
- **The browser stays held** after the session's end, and after a restart of the web server, until somebody signs in there with name and password. It has a cookie for that, `__Host-in-hand`,
  as closed as the session's (`HttpOnly`, `Secure`, `SameSite=Strict`), for 12 hours. Meanwhile `GET /app/signin` has no `"Windows"` among its `Ways`, and `GET /app/signin/windows` is 403
  `in_hand`: a Windows account says who signed in to the computer, and not who holds it.
- **Another browser at the same address,** which may be on the same computer, isn't held. It only isn't offered the Windows account, until somebody signs in from that address. The address
  decides nothing else, as many computers can come from one: **name and password are never refused for it.**

## Errors

All have one form, the API's `Problem` (`application/problem+json`): `status`, `code`, `title`, `detail`, sometimes `errors`. The page branches on `code` only. The API's are
passed on as they are. The web server's own:

| Status | `code` | What the page does |
|---|---|---|
| 401 | `not_signed_in` | Covers the screen, asks for sign-in, keeps what was typed |
| 401 | `session_ended`, with `EndedReason` | The same, and says why: the API's reasons, or `Restarted` when the web server was stopped |
| 403 | `in_hand` | The browser was given to a patient. Says "Please give this back to our staff" |
| 409 | `no_more_time` | There is no more time for this patient. The button goes away |
| 400, 405, 415, 422 | `bad_request` | The server can't read what the page sent: a fault of the page, or an open page that is older than the server |
| 403 | `csrf_failed` | Loads `/app/session` once and tries again; then says so |
| 404 | `operation_not_allowed` | A page that is newer than its web server, for a moment at each update; else a fault of ours. What a page asks by itself stays quiet then. For what somebody pressed it says that the server is being updated |
| 403 | `reading_only` | The web server only reads, as its practice has set it. Nothing was saved. Also for its own addresses, such as scanning |
| 409 | `another_user` | This tab belongs to somebody who was signed in before. It covers itself |
| 413 | `too_large` | More than 2 MB in a request that isn't a file, or 16 MB in `importLegacyReport`, whose text may have 15 MB. A file's limit is the practice's (`MaxFileBytes` of `getDocumentStore`), and the API says 422 `file_too_large` |
| 503 | `send_again` | Nothing was saved. The page sends the same file once more, with the same key |
| 502 | `api_unreachable` | "Open PMS can't reach its server". A save was not done: it can be sent again. No connection within 4 seconds counts as this too |
| 504 | `api_timeout` | The server was asked and didn't answer in time. Only for what reads |
| 502, 504 | `save_in_doubt` | A save went out, and its answer was lost. Says so, and never sends it again by itself, except what it saved by itself; only with the same `Idempotency-Key`, or after a look at the record |
| 421 | `unknown_name` | Nothing: the browser asked for the server under a name that isn't its own |

No answer at all means the web server or the network is away. Each answer has `Openpms-Request`, a number the page shows with an error.

## Files

Files go through the same addresses as all else, `/api/v1/...`, as the API describes them.

- **Up:** an operation with a form (`uploadDocumentFile`) takes a `FormData`. The file is passed on while it comes in and never held whole. 15 minutes at most.
- **Down:** `getDocumentFile` and others answer a `Blob`. A link to such an address doesn't work, as it lacks the headers of the page; the page fetches the file and then shows or saves it.
  Should an answer ever be shown by itself, nothing in it runs (`Content-Security-Policy` with `sandbox`).

## Pictures

Made by the web server from the file that `getDocumentFile` gives for the person who asks, so the API decides who sees which. It reads DICOM, PNG, JPEG, GIF and BMP:

| Request | Answer |
|---|---|
| `GET /app/images/{DocNum}/Full` | Every point of the image in the form `OPX1` ([image-viewer.md](image-viewer.md#what-the-web-server-should-send)), for the image viewer. With `Colors=2048` a picture in color comes as `Small` gives it, its longer side so many points, and with its own type; the page tells the two apart by `Content-Type` |
| `GET /app/images/{DocNum}/Small?Longest=600` | The whole image smaller, its longer side `Longest` points (at most 4096, never more than it has), JPEG or PNG. Brightness, contrast and filters of its record are in it. **Not** turned, flipped or cropped: a mount does that itself. `Openpms-Image-Width` and `Openpms-Image-Height` are the sizes of the real image, in which the record's crop is measured |
| `GET /app/images/{DocNum}/Whole` | Every point of the image as a file, for Export. Where the look of the record changes nothing and the file is a JPEG, or a PNG of at most 8 bits, it is the stored file as it is: it passes through without being kept, and says no size. Else it is made, with brightness, contrast and filters, as JPEG, or PNG if it is partly see-through, and has the two sizes of `Small`. Neither is turned, flipped or cropped |

- **The limit of `Whole`:** an image that is made has at most 67,108,864 points (2^26), such as 8192 x 8192; a larger one is 415 `no_picture`. Only one is made at a time and the others wait up to a minute
  before anything of them is fetched, then 503 `busy`. So ten at once take the memory of one: at most 160 MB for the file and 512 MB while it is made, in the room that all pictures share.
  What is sent goes in pieces. A file that passes through has no limit here.
- `Full` and `Small` have an `ETag`, and answer 304 to `If-None-Match`. The one of `Small` changes with the file and with its record.
- `SheetNum`, `SheetDefNum`, `PatNum`, `For`, `TaskNum` and `ClaimNum` are passed on to `getDocumentFile`, where they say why somebody may see the image.
- 503 `busy`, with `Retry-After`: many pictures are under way, and for 10 seconds there was no room in the memory or no processor. The page shows that it waits, and asks again.
- **How a camera was held (EXIF) is not applied** to `Small` and `Whole`, and a file that passes through still says it: the page draws it without. The Windows app puts it into the record as `DegreesRotated` when it takes the file in; applied here too, the photo would be turned
  twice. A browser does apply it when it is given the file itself.
- 415 `not_gray`, of `Full` without `Colors`: a PNG or JPEG with at least one point that has a color or is partly see-through. Its size and 16 bits don't matter. 415 `no_picture`: the file is none that can be shown. `getDocumentFile` still gives it. The API's own errors come through (`file_missing`, `store_unavailable`).

## The helper beside a browser

What it is: [helper.md](helper.md). Only in builds with the feature `helper`, until the page can use it; in others these addresses answer 404.

| Request | With | Answer |
|---|---|---|
| `GET /app/helper` | | `{ "Helper": { "Number": 7, "Computer": "ROOM-3" }, "Series": "..." }`. `Helper` is `null` when none was paired with this browser, `Series` when this session has begun none; after a reload the page goes on with it. `Of` then says whose it is, so that it never shows under another patient: `{ "PatNum": 912, "MountNum": 55, "ImagingDeviceNum": 12, "DocCategory": 135, "ProvNum": 3, "Slots": [...], "Why8Bits": "...", "IsOver": false }`, with `Slots` and `Why8Bits` as at the start. `IsOver`: it ended or never began, and keeps nobody from beginning another |
| `POST /app/helper/pair` | `{ "Code": "ABCD2345" }`, as the helper's window shows it; small letters, spaces and hyphens don't matter | `{ "Number": 7 }`, and the browser's mark as a cookie that scripts can't read. 422 `wrong_code` |
| `GET /app/helpers` | | `{ "Helpers": [{ "Number": 7, "Computer": "ROOM-3", "PairedBy": 3, "DateTPaired": "2026-12-31T23:14:09Z", "IsConnected": true, "MustUpdate": false, "DateTLastHeard": "..." }] }`, for Setup > Shared devices. `PairedBy` is a `UserNum`; `DateTLastHeard` is `null` for one that never came back |
| `DELETE /app/helpers/{Number}` | | 204, also when there is no such helper |

Pairing, removing and the list need the permission `Setup`; the web server asks the API. Else 403 `permission_denied`.

### Taking X-rays

The code: [`helper_start.rs`](../crates/web-server/src/helper_start.rs) for the start, [`helper_file.rs`](../crates/web-server/src/helper_file.rs) for the filing. Nothing of it was tried with a real sensor yet.

| Request | With | Answer |
|---|---|---|
| `POST /app/helper/series` | `{ "PatNum": 912, "ImagingDeviceNum": 12, "MountNum": 55, "Next": [702, 703], "ProvNum": 3 }`. Without `MountNum` and `Next`, but with `DocCategory`: single images. The page makes the mount before (`createMountFromDef`) | 201 `{ "Series": "...", "Slots": [{ "MountItemNum": 702, "Number": 1, "Bits": 8 }], "Why8Bits": "..." }`. Why none begins: below |
| `GET /app/helper/series/{Series}/events?Session=<SessionId>` | For `EventSource` | The stream below. 404 `no_series`: not a series of this session |
| `POST /app/helper/series/{Series}/target` | `{ "Take": 3, "Next": [702, 703], "AtOnce": false }`: the take that the page saw, and all the next slots in order, by `MountItemNum` | 204. 422 `unknown_slot`: one isn't in this mount |
| `POST /app/helper/series/{Series}/teeth` | `{ "ToothNumbers": "14,15" }`: which teeth the next single image shows, in American numbers. They stay until others are chosen | 204. 422 `unknown_tooth`: it isn't a list of teeth. 404 `no_series` also for a series in a mount, whose slots have teeth of their own |
| `POST /app/helper/series/{Series}/mount` | After a slot of the mount was changed: the web server reads it once more, so that the next image for it says in its file how it lies now | 204 |
| `POST /app/helper/series/{Series}/again` | `{ "How": "SameImage" }`, `GoOn` or `EndPart`, after a failure | 204 |
| `POST /app/helper/series/{Series}/stop` | | 204. Each press is told: the second means more than the first |

`target`, `again` and `stop`: 409 `helper_not_told` when the helper isn't connected or the series is over. All five count as activity, and so does each image that comes.

**The open stream is the sign that a page shows the series.** So a page opens it when it shows the series, and closes it when it turns to another patient. 30 seconds after the last one is gone the series ends.
It also ends when the person is signed out. Each event is called `helper`. Who opens the stream is first told how things stand, so nothing has to be kept in the browser:

| `Is` | With it |
|---|---|
| `Helper` | `IsConnected` |
| `Alive` | After each 5 seconds in which nothing else came. A page that hears nothing for longer has lost the connection, and shows no state as the one of now |
| `NotBegun` | `Why`: `Busy`, `TooLate`, `DiskFull` |
| `Over` | The series is over: nothing more is exposed. Images of it may still be on their way, and come as `Image`. Only the helper's word makes it so. If the connection goes before the helper has said that the series began, nobody knows whether it did: the page hears `Helper` with `false`, and `Over` or a `State` once the helper is back |
| `State` | `State`, `Take`, `Slot` and `Next` (`MountItemNum`, `Number`, `Bits`), `IsTestDue`, `Extras`: the helper keeps the sensor ready after the last slot, and a take without a `Slot` is for an [extra](helper.md#taking-x-rays). `State` is `Opening`, `Ready` (with `SaysSo`: only then the page may say "ready"), `Receiving`, `Storing`, `AllTaken`, `EndWaits` (with `WasAsked`), `Stopping` or `Failed` (with `Why`, `Code`, `MayBeExposed`, `MayHold`, `CanAskAgain`). What each means: [helper.md](helper.md#taking-x-rays) |
| `Teeth` | `ToothNumbers`: what the next single image gets |
| `Image` | `Image`, `Slot`, `MissingRows` (0 of a whole image; `null`: nobody knows), `ToothNumbers` (only of a single image), `Extra` (only of one without a slot in a series for a mount: its number; `null`: nobody knows what it is), `State`: `Arrived`, `Filed` (with `DocNum`, and `LacksWord`: it is incomplete, and its description couldn't be made to say so), or `Waits`: a person must look, and the slot must not look empty |

**Before a series begins** the web server asks the API, in the name of who is signed in, for the patient, the sensor with its settings, the mount and its category. An image that
can't be filed afterwards is an exposure too many, so all of it is looked at first:

| Answer | When |
|---|---|
| 403 `permission_denied` | Without `ImageCreate` |
| 409 `no_helper`, `helper_not_connected`, `helper_must_update`, `helper_busy` | No helper is paired with this browser, or it can't begin one now |
| 422 `not_a_sensor`, `device_elsewhere` | The device is none for X-rays, or is set up for another computer |
| 422 `device_without_source`, `settings_not_shared`, `settings_unreadable`, `settings_not_checked`, `settings_of_its_software`, `not_tested` | [The settings of the sensor](helper.md#the-settings-of-a-sensor) |
| 409 `patient_deleted`, `mount_of_other_patient`; 422 `category_missing` | The image would have no place |
| 422 `unknown_slot`, `how_many_slots`; 409 `slot_taken` | A slot isn't in the mount or is named twice, none or more than 200 are named, or one has an image already |

`Why8Bits` is a text for the page, `null` when nothing of what is to be taken is held to 8 bits. Until the API names the study of a mount ([G14](parity.md)) every X-ray is taken with 8.

**Filing.** An image goes into the chart by itself only if it is of a series that this session has begun, for the patient, mount and sensor of that series, and has its slot or is an extra. Anything else waits for a
person. The web server makes the file, gives it to the API (`uploadDocumentFile`) and files it with one call (`fileCapture`). Its `CaptureKey` is the key that the helper gave the
image when it arrived, so an image that is sent again is filed once. When the API can't be asked (no connection, 408, 429, 502 to 504) the same is tried again by itself. If the
patient was merged into another, it is filed for the one who was kept. Any other refusal needs a person, and the helper keeps its copy. A single image is filed with the teeth that were chosen when it came; the web server keeps them by the image until the sign-out. An extra is filed beside the mount (`Extra`), described with its number, which is kept the same way. One with rows missing goes the same way, and is then
named incomplete ([helper.md](helper.md#an-incomplete-image)).

**Not built yet:** filing a picture for display beside its original as a pair (until then the sensor isn't asked for one, so nothing is left out unseen), and a second exposure for a slot that has an image.

**Images that wait for a person.** What each way means: [helper.md](helper.md#images-that-couldnt-be-filed). The code: [`helper_waiting.rs`](../crates/web-server/src/helper_waiting.rs). `{Image}` is the image's key.

| Request | With | Answer |
|---|---|---|
| `GET /app/captures` | | `{ "Captures": [...], "Away": [{ "Number": 2, "Computer": "ROOM-4" }] }`: the images of all helpers that are connected, the oldest first, and the computers whose helper isn't. No names; the page asks the API for them |
| `GET /app/captures/{Image}/Small?Longest=600` | | The picture, for the one who decides. It is fetched from the helper each time and kept nowhere. 403 `permission_denied` also for a patient whom the API doesn't let this person open |
| `GET /app/captures/{Image}/Plan` | | Where **Assign** would put it now: `{ "To": "Beside", "Why": "SlotTaken", "PatNum": 912, "MountNum": 55, "MountItemNum": 702, "DocCategory": 135 }` |
| `POST /app/captures/{Image}/Assign` | `{ "To": "Beside" }`: as the person saw it. `DocCategory` where the plan has none; `"AsItIs": true` when rows are missing; `"IsTheirs": true` for one that was handed over again | 200 `{ "DocNum": 5021, "PatNum": 912 }`. Another `PatNum` than the plan's: the patient was merged. 409 `plan_changed`, with the new `Plan` |
| `POST /app/captures/{Image}/Reassign` | `{ "PatNum": 913, "Reason": "...", "DocCategory": 135, "ProvNum": 3 }`, and `AsItIs` | The same. By itself, without mount and teeth |
| `POST /app/captures/{Image}/Discard` | `{ "Reason": "..." }` | 204 |

Each image in the list has `Image`, `Helper`, `Computer`, `PatNum` with `IsPatientSure`, `MountNum`, `MountItemNum`, `SlotNumber`, `DateTaken` with `IsTimeSure`, `UserNum`, `ProvNum`, `ImagingDeviceNum`, `Width`,
`Height`, `Bits`, `MissingRows` (`null`: nobody knows whether rows are missing) and `Came`: `Asked`, `Extra` (one more than asked for), `Late` (after the end) or `Again` (handed over again).

- The list and the picture need `ImageCreate`, `ImageEdit` or `ImageDelete`; the three ways need one each, in this order. The API decides, also by the date.
- `To` is `Slot`, `Beside` (the mount) or `Single`. `Why` it isn't the slot: `SlotTaken`, `SlotGone`, `SlotUnknown`, `AfterLastSlot` (an extra), `OneMore`, `MountGone`, `MountOfOtherPatient`.
  `InChart`, with any place: an answer was lost, and the image is in this patient's chart already (`findCaptures`). **Assign** then makes no second one.
- 409 `patient_unknown`: an image that was handed over again may be of the patient before, so nobody is suggested. It can only be given to somebody, or discarded. But who takes the series that asked for it may assign it with `IsTheirs`, as long as the session has begun no other
  ([helper.md](helper.md#handed-over-again)).
- 409 `incomplete`, with `MissingRows`: rows are missing, or nobody knows. The page says so, and the person who still wants it sends `AsItIs`.
- 404 `no_capture`: it doesn't wait any more, somebody else has it just now, or its computer isn't connected.
- 409 `filed_elsewhere`, with `PatNum` and `DocNum`: it is in another chart already, as when an answer was lost or somebody moved it. It waits no more.
- 502 or 504 `save_in_doubt`, of the three ways: the answer was lost, and it may be done. The same once more finds out; the page offers nothing else for this image until then.
- 422 `reason_missing`, with `MaxLength`. 422 `no_file`, with `Why`: no file can be made of it, as of more than 8 bits without the name of a study. It waits on.
- **What is begun is done to its end**, also when the page is closed. The helper deletes its copy only after the number of the document, or after the line in the audit trail
  (`logCaptureDiscarded`). With any other answer the image waits on, and the same can be done once more: it is filed once. Was its document deleted meanwhile, a person files it as a new one.
- A file that was given to the API for an image that it then refused is taken back (`discardDocumentFile`). Left there, it would become a document by itself some day.

What may stand for an exposure without an image is written into the audit trail (`logCaptureEvent`), in the name of who began the series.

Helpers themselves come to `/helper/...`, only with HTTPS. What they sign belongs to the certificate that their connection was made to, so a renewed certificate needs
no restart and no new pairing.

## Papers

**`POST /app/papers/Sheets` is for a new sheet that nobody has typed into; one that is stored, filled or signed always goes by its number** (`GET /app/papers/Sheets/{SheetNum}`), as otherwise the paper would have today's words and not those that stand there. Only [a letter that is kept as its PDF](#a-letter-that-is-kept-as-its-pdf)
is made with what was typed into it.

What is printed, as a PDF for the page's viewer. The API says what stands on a paper, asked with the signed-in person's token, so it decides who sees it. [`crates/paper`](../crates/paper) draws it at
the places of the Windows app's print. Nothing is kept on the server.

| Request | With | Made from |
|---|---|---|
| `GET /app/papers/Claims?ClaimNum=71&ClaimNum=72` | 1 to 100 claims, one after the other in one PDF | `fillClaimForms`: each claim's own form, else the one of its plan |
| `GET /app/papers/Statements/{StatementNum}` | `Fresh`, `IncludePatientLastName`, `ExcludeTransfers`, each `true` or `false` | `getStatementPdf`. The API draws it, or has the one that was filed |
| `POST /app/papers/Chart` | [The chart](#the-chart-on-paper) | The entries that the page sends, compared with `getChartModule` |
| `GET /app/papers/ClaimForms/{ClaimFormNum}` | `Blank`, `true`: the form to be filled in by hand, with its pictures and no text at all, as the Windows app prints it | `getClaimFormWhole`. Without `Blank` a preview for the editor: really drawn, with each item's name in place of its text |
| `GET /app/papers/SheetDefs/{SheetDefNum}` | `Language`, for the fields of one language; if nothing is said, those without any | `getSheetDefWhole`. The same for a sheet's layout: names where texts will stand, and a frame with its name for what comes only with a patient (signature, table, patient's picture, tooth chart) |
| `POST /app/papers/SheetDefs` | The same `Language` and `Pictures`. The body is `SheetDef` and `Fields`, as `getSheetDefWhole` gives them | The body: a layout that isn't saved yet, drawn as the one above. Nothing is stored |
| `GET /app/papers/Fonts`, `GET /app/papers/Fonts/{File}` | | [The fonts for the page](#the-fonts-for-the-page) |
| `GET /app/papers/EForms/{EFormNum}` | | `getEFormWhole`. [Electronic forms](#electronic-forms) |
| `GET /app/papers/Deposits/{DepositNum}` | | `getDepositWhole`, on the practice's first layout for deposit slips (by description), else on the one that comes with the program |
| `GET /app/papers/ServiceDates/{PatNum}` | `Family`, `false` if nothing is said, and `Details`, `true` if nothing is said | `getAccountModule` with `ServiceDateView`, in the columns of the practice's display fields; on a sheet that lies across, made narrower together where they are wider than it |
| `GET /app/papers/Checks/{TransactionNum}` | `AccountNum`, the account that it is drawn on; `SheetDefNum`, the layout (without it the practice's only one for checks, else the one that comes with the program; 422 `layout_not_chosen` if there are several); `ClinicNum`, whose name and address stand on it (without it the practice's) | `getTransactionWhole`: a check as the transaction is stored. Each field stands where the layout has it, as the paper is printed already. 422 `check_not_printed` with `Reason`: `NotAnAsset`, `NoSingleCredit`, `NoAmount`, `NoPayee`, `NoCheckNumber`, `TooMuch` |
| `GET /app/papers/PerioExams/{PerioExamNum}` | `Previous` and `PreviousProbing`, as the two switches of the chart; `true` if nothing is said | `getPerioChart`, with the practice's limits and colors |
| `GET /app/papers/Sheets/{SheetNum}` | | `getSheetWhole`: a sheet as it is stored, with what was typed, ticked, drawn and signed |
| `POST /app/papers/Sheets` | The body of `fillSheet`, as it is: the layout, and what it is about. It is a POST because such a body can have a text of somebody's, which doesn't belong in an address. It changes nothing | `fillSheet`: labels, letters, consents, routing slips, prescriptions, and the paper of a treatment plan where the API's version has it (an older one says 422 `not_filled_here`) |

- **`ETag`** stands for what is on the paper. With `If-None-Match` a `GET` is answered 304 while nothing has changed; the API is asked each time. `Cache-Control: no-store`: the browser keeps nothing on a disk.
- **A paper is whole or there is none.** What can't be drawn yet is refused, with words for the person: 422 `paper_picture` (a picture that is no PNG, JPEG, GIF or BMP or has too many points, an image that was turned, cropped or changed, a mount, a claim form whose picture isn't in the store, is built into the Windows app or is an `.emf` or `.wmf`, a signature that only the pad's own software reads, a tooth chart that the page didn't send), `paper_font` (a
  letter that the server's fonts lack, or a server without any font), `paper_layout`; 422 `claim_not_filled` with `ClaimNum` and `Reason` (`not_found`, `patient_gone`, `no_claim_form`). 503 `no_fonts`: the server has none.
- **The audit trail.** The web server can't know whether somebody prints what the viewer shows, and the browser's viewer can print by itself, which no page hears of. So the page tells the API `Previewed`
  once when a paper is shown, and `Printed` each time that its own **Print** is pressed:

| Paper | The page calls |
|---|---|
| A claim | `logPrinting` with `Kind` `Claim`, or `MultipleClaims` once for each claim of several; from Edit Claim also `logClaimFormOutput`: `Previewed` when it is shown, `PrintedFromPreview` when it is printed |
| A statement | `logPrinting` with `Kind` `Statement` |
| A deposit slip | `logPrinting` with `Kind` `Sheet`, `Date`, `SheetDefNum` of the practice's layout or `Name` `Deposit Slip` |
| A perio exam | `logPrinting` with `Kind` `PerioChart` and `PerioExamNum` |
| Service dates | `logPrinting` with `Kind` `ServiceDateView`, which takes nothing else |
| A treatment plan | `logPrinting` with `Kind` `TreatPlan` and `TreatPlanNum` |
| A stored sheet | `logPrinting` with `Kind` `Sheet` and `SheetNum` |
| A new sheet | `logPrinting` with `Kind` `Sheet`, `Date`, `SheetDefNum` or `Name`, and `PatNum` if it is a patient's |

  The call `openPaper({ … })` of the page does both ([README](../web/src/app/README.md)). The viewer shows the file without the browser's own buttons. Who prints with a key while the cursor is in the file itself has
  the line `Previewed`.

- **Pictures on a layout,** such as the practice's logo, come from the API (`getPracticeFile`), the clinic's own where it has one; an image of the patient's from `getDocumentFile`. Each is read
  by `crates/pixels` first: PNG, JPEG, GIF or BMP, 16 million points at most for all of a paper. A patient's picture that is gone or damaged leaves a frame
  with "This picture is missing.", and so does any on a signed sheet, as in the Windows app since 1.0.4. A logo on a sheet that nobody has signed leaves its place empty. How many are missing stands in the header
  `Openpms-Missing-Pictures`, and the page says it above the paper. One that is there and can't be read is no missing one: then there is no paper, and the refusal says why.
- **What a person has chosen** stands in the address: `Pictures=false` and `Cut=true`, for a deposit slip and for a sheet, stored or new. Neither happens by itself.
- **The pictures of claim forms** are the practice's files in `ClaimForms`, drawn below all texts if the form has Print Images, and moved by its offsets. As in the Windows app, one whose name ends in `.gif`
  fills its item, and any other is as large as its points to an inch make it (96 if the file says nothing). Backgrounds of forms that are bought printed (ADA) are never drawn: such a form alone is a white page.
  Where a picture is gone, the Windows app prints without it; here a person says so first.
- **Without its pictures** a claim, a deposit slip or a sheet is made with `Pictures=false` in the address. The page says so before, and a person chooses it; it never happens by itself.
- **A stored sheet** is printed as it is stored. A signature is drawn with its day, and with the signer's name where a user signed. One that no longer fits what stands on the sheet is an empty box
  above these lines, as in the Windows app. Refused are a signature that the server doesn't give as it is drawn (before the version after 1.0.0, and a signature pad's at all times), 409 `sheet_deleted`, and 409 `sheet_filed` with the `DocNum` of the PDF that was made of it, which is then its paper.
- **No layout is refused for its font.** In this order: the font itself; the free one with the same widths (`MATCHES` in `crates/paper/src/fonts.rs`); what somebody has said that stands in, as for Microsoft Sans Serif; the nearest one (`NEAREST`): with serifs
  Liberation Serif, of one width Liberation Mono, for every other name Liberation Sans. Only the last is told, in the header `Openpms-Other-Fonts` (`["Tahoma"]`), and the page says it above the paper: lines can end elsewhere than in the Windows app. The page has the same table.
- **No text of a sheet ends without a word,** by the rule that the Windows app has too: for prescriptions from 1.0.5 on, for all sheets from 1.1 on. A field that grows does so first. A text that then has no room of its own gets smaller by half a
  point at a time; if that isn't enough, it returns to its own size:

  | | Not smaller than | Without room even then |
  |---|---|---|
  | Names and addresses: on a prescription a filled field whose name begins with `pat.`, `patient.`, `prov.`, `clinic.` or `practice.`; on any other sheet those of the list `Addresses`, also those that a patient fills, in [`names.json`](../web/src/app/sheets/names.json), a fixed text in a field lower than three times its font that holds the patient's last name or a state with its ZIP ("Patient: Maria Muster"; the Windows app sees the layout's `[nameFL]`, which is gone once it is filled); on a label a fixed text of several lines | 6 points | Somebody is asked |
  | The city line of a label to a patient, a carrier or a referral, and a fixed text with all lines of its address | 6 points | There is no label: it can't arrive |
  | The last name (`LastNames`) on a sheet with a box for the patient's signature | 6 points | There is no paper: half a name is another person's |
  | All other texts of a prescription: drug, directions, quantity, refills, fixed and typed ones | 8 points | There is no paper |
  | All other texts of any other sheet | 8 points | Somebody is asked |

  - **No paper:** 422 `paper_no_room`. **Asking:** 422 `paper_cut`, until the page sends `Cut=true`, because a person has agreed. Then the text ends at the foot of its field. Both answers name the texts in `Fields` as the staff say it
    (`Words` in `names.json`): "the patient's name", on a sheet for several prescriptions "the directions of" and the drug. A field that the table hasn't has its name in the layout, and a text without one its first 40 letters. That table is one file for both programs.
  - **Small things:** a font that is smaller already stays. A text that misses its room by no more than 2 percent of the field's width is set that much wider. On a prescription half of the tails of its last line's letters have to be there, elsewhere its feet are enough; but once a text has to be smaller, it gets so small that half of its tails are there too, if 6 or 8 points allow that.
  - **On a paper that is always one page** (labels, deposit slips, checks) a long address can move what is below it over the end, which no field by itself shows. Then all names and addresses get smaller together, and the sheet is laid out anew each time, until
    nothing ends below the page or they have 6 points. Amounts and dates keep their size.
  - **A prescription and its signature are never on two papers,** and a long address moves nothing that is prescribed: it takes the free room above the drug and moves only other names and addresses there (`crates/paper/src/prescription.rs`, after `SheetPrescriptionRoom`
    of the Windows app). A practice's own layout for several can have more than one page if each prescription is whole on one of them and has a line or box to sign on below its drug; an unused place needs none. In doubt, and for anything else, there is no paper: 422 `paper_apart`, whatever the page asks for. The page then offers to print several one by one. A place that is used neither by a prescription nor by the word VOID stays empty, without a line to sign on.
  - **A built-in prescription** (`BuiltIn`: `Rx`, `RxMulti`, `RxInstruction`) has the API's texts in the places of the newest layout, `papers/filled/prescriptions.json`, as in the Windows app since 1.0.5: the API 1.0.0 has room for two lines of directions
    only. If the API's has other fields, it stays as it came; so does a practice's own layout, and a sheet that is stored.
  - **An empty field makes no paper.** A last page on which nothing would stand but the empty end of a text field isn't printed, as where a long address moves the empty field for notes over the end. Any word, line, frame, picture or box for a signature there keeps it.
  - **A name is shortened only where it is known whose it is,** once it has no room and was looked up (`getPatient`): all words of the name on the paper have to be this person's first, middle and last name, with a title before, "Jr" and titles behind a comma. "Mary Ann
    Lee" isn't Ann Lee. First the preferred name goes, then titles and middle names, then the first name becomes its initial, never less; "Jr" stays with the last name. **On a lab slip the first name stays whole:** "M. Muster" can be two patients, and the work is made for one.
    Where that isn't enough, or the name is somebody else's, there is no label and no lab slip (`paper_no_room`); on any other sheet somebody is asked, and its end is missing then (`papers/filled/shorter.json`). The Windows app also knows providers and referrals, and shortens
    their names; here they are somebody else's.

  The browser's print has the same rule ([the sheet editor](pages/sheet-editor.md)). `crates/paper/tests/cases.json`, `crates/paper/tests/rx-multi.json` (128 cases, as the Windows app printed them) and `crates/web-server/src/papers/filled/whole.json` hold both together.
- **A claim form** has boxes of a fixed size, and the claim has to go out. So a text that is too long for its box is cut there, as in the Windows app, and the answer says so in the header `Openpms-Cut`:
  `[{ "ClaimNum": 71, "Fields": ["Remarks"] }]`. The page shows it above the paper, before anybody prints.
- **The box for a signature is never cut** by the end of a page: it goes to the next one with all that is below it, signed or not, as in the Windows app.
- **A signed treatment plan** is never made anew: 409 `treat_plan_signed`, with the `DocNum` of the copy that was filed when it was signed, if there is one. That copy is its paper (`getDocumentFile`). A plan
  that was saved and not signed has the rows that were saved, on today's layout and with today's patient, practice and benefits, as in the Windows app.
- **What is stored and what is today's.** A perio exam, a deposit slip: the readings and amounts are the stored ones; names, limits, colors and the layout are today's. A statement: the filed document, if
  there is one and `Fresh` isn't `true`. A claim form is always filled from today's records, so it need not be what the payer got; the page says so at a claim that was sent. All this is as in the Windows
  app.
- **The marks of a perio exam** have a shape each, as in the Windows app since 1.0.4: plaque a block, calculus two, bleeding a drop, suppuration a ring. So they are known on a print in gray too. The lines
  with the indexes below the chart have the same shapes before them and say what each means.
- **The lists of teeth below the chart** go on on a second line where they have no room, broken between two numbers, and then stand closer. In the Windows app they run off the paper.
- **The tooth chart of a treatment plan or of a referral letter** is drawn by the page, which sends it with the request as one more member of the body, `ToothChartPicture`: a PNG of at most 1 MB in Base64. The PDF's title then
  says that the page has drawn it. Its legend is drawn here. Without the picture the page sends `ShowToothChart` false in `TreatPlanShow`, and says that the paper has none.

### Electronic forms

An eForm as it is stored, with its questions and answers in order and side by side where the form has them so, as on a wide screen.

- **What another answer has hidden is left out,** with all that hangs on it, though its answer is kept. So is what is asked of minors only, if the patient is none. Ages count by the day of the form
  once it is signed, so that the paper shows what was signed, and by today before. The page has the same rules; [`eform-cases.json`](../crates/paper/tests/eform-cases.json) holds both together.
- **Nothing is cut off:** an answer that is longer than its box makes the box higher. A row goes to the next page whole if it has no room. Where the screen has a new page, the paper has a line across
  and goes on, as in the Windows app.
- **The texts of the form** keep what is bold, slanted or underlined, sizes, colors, alignment and lists; all letters are Arial's. A text with a table or a picture makes no paper (`paper_layout`).
- **A signature** is drawn with its day below. One that no longer fits the answers is an empty box. A signed form is refused (`paper_picture`) where the server doesn't give the signature as it is drawn,
  which no version does yet.
- **Names:** the person of the family and the insurance that were picked are read anew, in the name of who prints.

### A letter that is kept as its PDF

The API keeps a referral letter with a tooth chart, or with the table `ReferralLetterProceduresCompleted`, as its PDF and none of its fields. So its paper is made before it is saved, and what was typed
into it comes from the page: `POST /app/papers/Sheets` with the members of `fillSheet`, `ToothChartPicture`, and `Typed`:

| Member of `Typed` | |
|---|---|
| `Fields` | All fields in the order in which `fillSheet` gave them, each with `FieldType`, `FieldName` and `FieldValue` as it stands on the page; after them the lines that somebody has drawn on the letter (`Drawing`) |
| `Grids` | The tables, as `fillSheet` gave them |
| `Signatures` | Each with `Field`, the place of the box in `Fields` from 0. By hand: `Strokes`, `BoxWidth`, `BoxHeight`; the day under it is the letter's. By the button: `Digital` `true`, and `DigitalAt`, when it was pressed (at most a day ago; now if nothing is said), so that the same letter drawn twice says the same. By [a second person](#a-second-person): `SignerId` too. The value of a box itself stays empty |

- **The web server fills the letter once more** and takes from the page only what a person may change there, as in the Windows app: texts that aren't locked (`IsLocked`), check boxes, and lists with one
  of their own choices. Font, place and everything else are those of the layout.
- **Anything else that differs, and there is no paper:** 409 `sheet_changed` with `Fields`, the places of those that differ, and `Grids`, whether the tables do. Never a text. The page opens the letter anew.
- For any other sheet 422 `sheet_not_saved`: it is saved first and printed by its number.
- **Who signs is never the page's word.** The web server asks the API who the person is, and writes an electronic signature as the Windows app does: "Digitally Signed by DOC- Muster, Maria" (without a provider the user's name and number),
  and the time on the practice's clock. Under a signature of a second person who is a provider stands "By:" with their name, as on a stored sheet. What the layout doesn't allow is refused: 422 `signature_not_allowed` (a box only for
  providers, a box without the button), 403 `signer_ended`. The second person's sign-in goes on, as the letter may be drawn again until it is saved; the page ends it then.

### The chart on paper

The words of the chart's list are made in the page, as the API gives facts. So for the progress notes and the day report for a hospital the page sends its entries. That must not be a way to have any
text printed under a patient's name:

1. **Each entry names its record** (`ObjectType`, `ObjectNum`) and has the raw values that it was made of (`Seen`), its `Cells` and its `Note`. The page sends no title, no name and no date of today.
2. **The web server reads the chart again,** in the name of who is signed in, and compares: the raw values; the cells that follow from them (date, time, tooth, status, amount, marks); and every note, word
   for word. Two notes are shorter on purpose, and the paper shows them so: of a commlog that the program wrote itself the first line, at most 38 letters, with `(...)`; and `Raw HTML Email` for such an e-mail.
   Of a cell in the page's own words, at most 100 letters may be something else than what the record has, and 255 of a procedure's description.
3. **One difference, and there is no paper:** 409 `chart_changed` with `Changed` (`ObjectType`, `ObjectNum`, and `What`: names of columns and values), `Gone`, and `New`, the number of entries that the
   page doesn't know (`Known` is how many it has). Never a text. The page reads the chart anew and asks whether to print it as it is now.
4. **At the top stands what is shown and what isn't:** view, days, boxes, search, teeth, older entries that weren't loaded, and how many entries are left out. The web server counts them itself.
5. **At the foot of each page:** when it was printed and by whom, "as shown on the screen", and the number of this print.
6. **The trace comes first.** The web server writes the line into the audit trail (`logPrinting`, `Previewed`) before it gives out the paper; without the line there is no paper. The page tells only `Printed`, when
   its **Print** is pressed. The program's log has the number of the print and a check sum of the PDF, and no text.

| Member of the body | |
|---|---|
| `PatNum`, `Kind` | `ProgressNotes` or `HospitalDayReport` |
| `Filter` | For the progress notes: `View`, `IsChanged`, `From`, `To`, `Period` (its words, such as `Last year`), `Boxes` (names of those that are on), `ShowsNotes`, `Audit`, `SuperFamily`, `Automatic`, `Search`, `Teeth` |
| `Day` | For the day report: `2026-12-11`. It has all completed procedures of that day, whatever the boxes say, and nothing else |
| `Known`, `OlderFrom` | How many entries the page has in all; the day of `NotesNext` when somebody goes on without the older ones |
| `Columns` | `Name`, `Heading`, `Width`, 40 at most |
| `Rows` | `ObjectType`, `ObjectNum`, `Seen`, `Cells`, `Note`, `Color`, `Ground` (`#0000b4`); 20,000 at most, the body 32 MB |
| `WithoutPicture` | `true`: the day report without the patient's picture, which somebody has chosen. The paper says so |

- **Nothing is cut off:** a note goes on on the next page, and a letter that no font has, or a cell longer than a page, makes no paper (`paper_font`, `paper_layout`). Below an e-mail whose text goes on (`IsNoteCut`) the
  page puts "This e-mail goes on. Only its beginning is here."
- **Birth dates and Social Security numbers are printed in full** on every paper, also for a person from whom the screen hides them ([decisions.md, 33](decisions.md#33-birth-dates-and-social-security-numbers-on-paper)).
  The API fills sheets and claim forms that way. For the day report and the perio exam the web server reads the patient with `ForPrint`, and the API then writes the line in the audit trail itself. An
  API before the version that serves `getTreatPlanModule` answers as for the screen: then the day report says "not shown", and the perio exam has no birth date.
- 422 `nothing_to_print`: no entries, or a practice that hides what is for hospitals (`EasyHideHospitals`).

### The fonts for the page

Who edits a layout sees where its lines break, and a paper has to break them there too. So the page measures with what the papers are drawn with. `GET /app/papers/Fonts`:

```json
{
  "Fonts": [{ "Name": "Arial", "Bold": false, "FontFile": 4, "IsStandIn": false, "Ascent": 0.9052734375, "Descent": 0.2119140625, "Pitch": 1.14990234375 }],
  "FontFiles": [{ "Family": "Liberation Sans", "Bold": false, "Units": 2048, "Widths": [[32, [569, 569, 727]]], "File": "0123456789abcdef" }]
}
```

- **`Fonts`** has every name that a layout can use. A font that isn't among them is missing here, and a paper with it is refused (`paper_font`). `FontFile` is the place in the second list. Heights are parts of the font's size.
- **`IsStandIn`:** the letters are not as wide as those of the font with this name, so lines can break elsewhere than in the Windows app's print.
- **`Widths`:** the code of a letter, then its width and those of the letters after it, in units of which `Units` are one size of the font.
- **`File`** is for `GET /app/papers/Fonts/{File}`, the font itself. `null`: its maker doesn't let everybody install it, as with fonts that a practice has added, or the file holds several. The name stands for the content, so the page keeps a file as long as it is open.
- Refused in a patient's hands, as all papers are. The page reads them before.

**Not built yet:** the teeth of the chart on paper, the graphical perio chart.

**One knowing difference from the Windows app's print:** a margin above the enamel (+2) isn't counted among the teeth with a large margin. The Windows app counts the number as it is
stored, 102, in the line below the chart, though it doesn't show it in red. Here both follow what is shown, as on the page's chart.

## Scanners and printers in the network

**Decided on 2026-12-31, and built.** Both were tried against made-up scanners and a made-up print system only. The practice's list comes from the API, in
[this form](parity.md#the-list-of-scanners-and-printers-g10). An API that doesn't have that preference yet gives two empty lists: the page then offers no scanner and lets the browser print.
The web server reads the list in its own name and not in a person's, as only `Setup` may see addresses, marks and queues; a page gets names. It is read each time, so a change in Setup
counts at once. Why it is so: [design.md, 9.4](design.md#94-scanning-documents) and [10](design.md#10-printing-and-pdf). Scanning is done by
[`crates/scanning`](../crates/scanning), paper by [`crates/paper`](../crates/paper).

**Scanning.** A *scan* is what one person has on the way from a scanner to a record: pages that are not filed yet.

| Request | With | Answer |
|---|---|---|
| `GET /app/scanners` | | `{ "Scanners": [{ "Id": "front", "Name": "Front desk", "IsEncrypted": true, "FirstFor": ["FRONT-1"] }] }`. Never an address |
| `GET /app/scanners/{Id}` | | What the scanner offers now: `{ "Sources": [{ "Source": "Feeder", "IsBothSides": true, "Colors": [{ "Color": "Gray", "Resolutions": [200, 300] }] }] }`. It is asked each time |
| `POST /app/scanners/{Id}/scan` | `{ "Source": "Feeder", "IsBothSides": true, "Resolution": 300, "Color": "Gray" }`. `Source` is `Feeder` or `Glass`; `Color` is `BlackAndWhite`, `Gray` or `Color`; `Size` may be `Letter` (if nothing is said), `Legal` or `A4`. `ScanId` adds pages to a scan | 202 `{ "ScanId": "..." }`, at once. What the scanner says to it comes as the end of the scan |
| `GET /app/scans/{ScanId}` | | `{ "ScanId": "...", "Pages": 7, "Is": "Running" }`; then `Done`, or `Stopped` with `Reason` and `Title`. The pages that came stay in both cases. `Filed` with `DocNum` when they are a document |
| `GET /app/scans/{ScanId}/pages/{Number}` | | The page, a JPEG, as the scanner gave it |
| `POST /app/scans/{ScanId}/stop` | | 204. The scanner is told to end |
| `POST /app/scans/{ScanId}/file` | `{ "PatNum": 912, "DocCategory": 135, "Description": "...", "ImgType": "Document", "Pages": [{ "Number": 2, "Turned": 90 }, { "Number": 1 }] }`. `ImgType`: `Document` (if nothing is said), or `Radiograph` or `Photo`, which take exactly one page. `Turned`: degrees to the right, 0 if nothing is said. What isn't named is dropped | 200 `{ "DocNum": 5021 }` |
| `DELETE /app/scans/{ScanId}` | | 204. The pages are gone. Not while they are being filed |
| `POST /app/scanners/test` | `{ "Address": "https://..." }` | For Setup: `CertificateMark` (`null` with `http`), and `Sources` as above. Nothing is kept |

- **The test takes an address that somebody types.** So that nobody can look around in other networks or in the server itself with it:
  - It needs `Setup`, and takes only `http` and `https`.
  - The server connects only to addresses of private networks (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `fc00::/7`), never to itself. What counts is the address that a name
    leads to, looked at right before connecting, and the connection goes to just that one. This holds for each connection to a scanner, not only for the test.
  - The answer says what a scanner offers, or one of the fixed words below. It never repeats anything of what another kind of device or server has answered.
  - Each try is in the log: the user's number, the address as typed, and how it ended. An address with an `@` is left out, as there may be a password in it.
- **The event `scan`**, `{ "ScanId": "...", "Pages": 7, "Is": "Running" }`, comes over `/app/events` with each page, only to the session that scans.
- **From pages to a document.** The pages become one PDF, in the order and turned as the page says; the pictures in it are the scanner's own bytes, not made anew. One page alone
  stays the scanner's `.jpg`, also when it is turned: its turn stands in the record (`DegreesRotated`), as with every other image. A radiograph gets its heading for print (`PrintHeading`).
  The Windows app does it alike: a picture for one page, a PDF for several. Then `uploadDocumentFile` and `createDocument`, both for the signed-in person, with a
  `FileKey` that comes from the scan, its pages and the patient. So the same filing can be sent again and never makes two documents; it needs no key from the page. The pages are dropped only
  when the document is recorded. Filing goes on when the page no longer waits for it. When the API refuses the document for good, the file is taken back (`discardDocumentFile`); after
  a conflict (409) the same filing may be sent again.
- **A file larger than `MaxFileBytes`** (`getDocumentStore`) can't be filed. The scan stops at that size and says so, before somebody has sorted 200 pages. Where the practice's server takes no files at all, no paper is drawn in.

**Printing.** Only what the web server has drawn itself or fetched from the API for this person is printed. The page sends no file to print. So far these are PDFs of the record; papers that the
web server draws come with the pages that need them.

| Request | With | Answer |
|---|---|---|
| `GET /app/printers` | | `{ "Printers": [{ "Id": "labels", "Name": "Labels, front desk", "Is": "Ready", "Reason": null }] }`. `Is`: `Ready`, `Printing`, `Stopped`, or `Missing` when the print system doesn't have it. An empty list: the browser prints. `For` (a `PrintSituation` of the API) and `IsFirst` come once browsers have names |
| `POST /app/printers/{Id}/jobs` | `Idempotency-Key`; `{ "DocNum": 5021 }`, a PDF of at most 32 MB, and `Copies`, 1 to 20 | 202 `{ "JobId": "..." }`, once the print system has it |
| `GET /app/printers/{Id}/jobs/{JobId}` | | `{ "Is": "Waiting", "Reason": "PaperEmpty" }`; then `Printing`, `Done`, `Stopped`, or `Gone` when the print system has forgotten it |
| `GET /app/printers/queues` | | For Setup: `{ "Queues": [{ "Queue": "Labels", "About": "...", "Place": "...", "Is": "Ready", "Reason": null }] }`, the printers that the server's print system (CUPS) knows. New ones are added there, by the server's administrator |

- **The same key never prints twice** within 10 minutes. When the print system's answer is lost, the answer is `print_in_doubt`, also to the same key again: a person looks at the printer first.
  After any other refusal nothing was printed, and the same key may try again.
- **A stored picture isn't printed by the server,** but by the browser. Its file lacks what the record says about it (turned, cropped, brightness), so the paper would show something else than the screen.
- **A tray** that is used for one kind of paper is a printer of its own in the print system. So the page chooses from one list, and nobody sets trays in two places.
- **`Reason`** is one of `PaperEmpty`, `PaperJam`, `CoverOpen`, `InkEmpty`, `Paused`, `NotReachable`, or `null`. Nothing that a printer wrote itself goes to the page.
- **The print system learns nothing about a patient** but the paper itself: each job is called "Open PMS". It runs on the web server's own computer, and another address isn't accepted.
- **The web server itself calls `logPrinting`**, once the print system has taken the job. It tries for half a minute; should the API not take it then, the
  program's log says so.

**Who may do what.** The web server asks the API for the person's rights; the page's buttons are only for the eye.

| What | Permission |
|---|---|
| Scan | `ImageCreate`, asked before the paper is drawn in, and again by the API at filing |
| Print | Every member of staff. Whoever can't read a record gets nothing of it to print |
| The list of scanners and printers, test, queues | `Setup`. The list is one preference, in [this form](parity.md#the-list-of-scanners-and-printers-g10). Others get only names from it |
| Which printer for what, at which computer | `PrinterSetup`: `setPrinter` of the API, with the name from the list. On that computer the Windows app finds no printer of this name and goes on to its default one |

**What stays in memory.** Nothing of a scan or a paper is written to a disk, and none of it is in the log.

| | Limit |
|---|---|
| One scan | 200 pages, 128 MB (`OPENPMS_WEB_SCAN_MB`), and never more than `MaxFileBytes` |
| All scans | 512 MB (`OPENPMS_WEB_SCANS_MB`). Without room for a new one: 503 `no_room`, before the paper is drawn in |
| One session | One scan. One scanner works for one scan at a time |
| A scan that nobody touches | 15 minutes. At sign-out, at the session's end and when another person signs in, it is gone at once, and the scanner is told to end |
| A PDF on its way to a printer | 32 MB, two at once; others wait. Papers that the web server draws: 10 minutes, 64 MB for all, when they come |

**To be measured** with a real scanner. Until then the sizes are estimates: a gray letter page of 300 dpi is taken as 1 MB at most, so 128 MB hold 60 sheets with both sides.

**Errors.** 502 `scanner_unreachable`, `scanner_certificate` (another one than Setup's); 422 `scanner_says`, with `Reason`: `FeederEmpty`, `PaperJam`, `CoverOpen`, `AsksForSignIn`,
`NotOffered`, `TooLarge`, `TookTooLong`, `Cancelled`, `NotUnderstood`; 422 `scanner_address`, for one that a scanner can't have. They have a `Reason` too. 404 `no_such_scan` and `no_such_scanner`,
also for a scan or a job of another session, as if there were none.

| When | Codes |
|---|---|
| Beginning to scan | 409 `scanner_busy`; 409 `scan_open` with the `ScanId` of pages that aren't filed yet; 409 `files_not_accepted`; 503 `no_room` |
| Printing | 502 `printer_unreachable` and `printer_refused`: nothing was printed. 502 `print_in_doubt`. 422 `not_printable`: the browser prints it. 404 `no_such_printer`, `no_such_job` |
| Filing | 409 `scan_at_work`: still scanning or filing. 422 `bad_pages`, also for a radiograph or photo of several pages. 422 `page_broken` with the `Number` of a page that can't be read: leave it out. `save_in_doubt`: send the same again |

**Decided with it**

| | |
|---|---|
| The list | One preference of the API (G10). No file on the server takes its place: that would be a second one to look after |
| A scanner that asks for a name and password | Not in the first version; the page says that it asks. Whether any scanner does is not known |
| Small pictures of pages | None at first. The browser shows the page itself smaller |
| Which printer for what, at which computer | Until browsers have names ([design.md](design.md#33-several-people-at-one-computer)) the person chooses, as `setPrinter` takes only a computer that the API knows by name. Later a computer with both apps shares one choice |
| Scans that aren't a patient's images (EOBs, files of a task) | Later: the same scan with another end (`attachEob`, `createTaskAttachment`) |

## Copy of the schedule

Today and the next open day, to read while the API or the database is away. What is in it, who sees it and how it is kept: [the page](pages/schedule-copy.md). The web server makes one for each person who is
signed in, in their name and by itself (`Openpms-Background`): 20 seconds after signing in, then every 15 minutes, and at once on a new day.

| Request | Answer |
|---|---|
| `GET /app/schedule-copy` | `{ "ReadAt": "2027-01-11T10:42:03-08:00", "Days": ["2027-01-11", "2027-01-12"] }`. 404 `no_copy`: this person has none |
| `GET /app/schedule-copy/Back` | `{ "IsBack": true }` when the API answers `getHealth` with 200, so its database too. The web server asks in its own name, at most every 15 seconds for everybody together, and waits 5 seconds. It names nobody and doesn't keep the session alive |
| `GET /app/schedule-copy/{Day}` | `ReadAt`, `Date`, `Rows`, and `NotShown`: operatories that this person may not see. That it was looked at is written down first |
| `POST /app/schedule-copy/{Day}/printed` | 204. Before the browser's print window opens |

- **Whose copy** is never said in a request: it is that of the session. In a patient's hands it is 403 `in_hand`.
- **A session that nobody has used** ends here too when the API can't be asked: after the practice's time without use, with `EndedReason` `Idle`.
- **The audit trail** gets each look and each printing when the API is back (`logScheduleCopyUse`), from the person's next session, and after 7 days from anybody's. A use keeps its `Idempotency-Key` until the
  API has it, so it is entered once.

## HL7

| Request | Answer |
|---|---|
| `GET /app/hl7/definitions` | `{ "Definitions": [...], "Fields": [...] }`: the six definitions that the program has built in, each as `getHL7DefWhole` would answer a new one, without keys, with its messages, segments and fields; and all fields that a definition can name, with their type and table |

The program has them in its code alone, and the database only while one is enabled, without its messages: so no operation of the API answers them. The web server has them in
`crates/web-server/src/hl7/definitions.tsv`, which `tools/hl7_definitions.py` makes from the program's code. Everybody who is signed in may read them, as the API lets them read the practice's own.

## Live changes

`GET /app/events?Session=<SessionId>`, a stream for `EventSource`, one for each browser window.

| Event | Data | What the page does |
|---|---|---|
| `change` | The API's `SystemEvent` | Reads again what it touches, if older than this |
| `position` | `{ "Series": "...", "EventNum": 5020 }`, at once and then every 5 seconds | The first: begins, and reads its screens now. Each: up to here nothing was missed. None for 15 seconds: "Changes may not show", connect again |
| `reset` | | Everything shown is read again |
| `session` | `{ "Is": "Ending", "Seconds": 60 }`, `{ "Is": "Ended", "EndedReason": "Idle" }` or `{ "Is": "Changed" }` | The quiet bar; the cover; ask for `/app/session` and `getAuthMe` again |
| `version` | `{ "Version": "0.1.1" }` | "A new version is ready", at the next change of page |

After a break the browser sends the last number by itself (`Last-Event-ID`), and the stream goes on from there; a page that opens it anew gives the number in `After`. The `id` of an event is for that alone; it is not the number of the API.

Which screen an event touches is generated from the specification (`x-changed-by`) into `web/src/api/changed-by.ts`, and for each list of `getReferenceData` (`x-lists`) into `web/src/api/lists.ts`.

## Starting it

Everything is given in the environment. How a practice sets it up, with a package, its own keys and a service: [INSTALL.md](../packaging/INSTALL.md).

| Command | What |
|---|---|
| `serve`, or nothing | Serves. Ctrl+C and `SIGTERM` end it: everybody is signed out at the API first |
| `check` | Looks at the settings, the page, the fonts, the directory, the API and what it knows of this client, and says in plain words what is missing. It changes nothing |
| `--version` | Its version |

| Name | What |
|---|---|
| `OPENPMS_API_ADDRESS` | The API: `https://name:port` |
| `OPENPMS_API_AUTHORITY` | File (PEM) of the authority that the API's certificate comes from |
| `OPENPMS_API_CERTIFICATE`, `OPENPMS_API_KEY` | Files (PEM) of this program's own certificate and its key. The API knows it as a client that signs its users in itself and serves the page to browsers (`AuthenticatesUsers`, `ServesBrowsers`) |
| `OPENPMS_WEB_LISTEN` | Where it listens, `127.0.0.1:8080` if nothing is said. Another address than this computer's own needs HTTPS |
| `OPENPMS_WEB_CERTIFICATE`, `OPENPMS_WEB_KEY` | Files (PEM) of the certificate for the browsers, with those between it and its authority, and its key. Changed files are taken within a minute, without a restart |
| `OPENPMS_WEB_BEHIND_PROXY` | `yes`: nginx, or another proxy, on this computer stands in front and has the certificate for the browsers. Then the server listens on `127.0.0.1` only, without HTTPS, and takes the browser's address from `X-Real-IP`, which the proxy has to set and not to add to. A request without it, or with one that can't be read, is refused: 400 `unnamed_browser`. `no` if nothing is said: then the header is ignored. Why: [decisions.md](decisions.md#35-behind-a-proxy) |
| `OPENPMS_WEB_NAMES` | The names that browsers may use, with the port if it isn't the usual one, with commas between them. Needed with HTTPS and behind a proxy; otherwise `127.0.0.1` and `localhost` with the port |
| `OPENPMS_DIRECTORY_ADDRESS` | For name and password: the practice's directory, `ldaps://dc.example.com`; several with commas, the next is asked when one is away. Without it there is no form |
| `OPENPMS_DIRECTORY_DOMAIN` | The domain's short name, as before the `\` in `EXAMPLE\anna` |
| `OPENPMS_DIRECTORY_AUTHORITY` | File (PEM) of the authority that the directory's certificate comes from |
| `OPENPMS_KERBEROS_REALM` | For the Windows account without typing: the domain as Kerberos writes it, `EXAMPLE.COM`. `KRB5_KTNAME` names the key table with the key of `HTTP/<first of OPENPMS_WEB_NAMES>`. Only in a program built with `--features kerberos` |
| `OPENPMS_WEB_READING_ONLY` | `yes`: everything can be looked at, and nothing of the practice's data can be changed; what is printed still has its line in the audit trail. Each operation that saves is refused here, with 403 `reading_only`, and so is every address of this server that isn't a read, but for a list by name (`WHILE_READING` in `guard.rs`): signing in and out, drawing a paper, printing it. Nobody can scan or hand a browser over to a patient. The page says at its top that it only reads. `no` if nothing is said |
| `OPENPMS_WEB_HAND_MINUTES` | How long a patient may have a browser that was handed over, 30 if nothing is said; 1 to 720 |
| `OPENPMS_WEB_HAND_MORE_MINUTES`, `OPENPMS_WEB_HAND_MORE_TIMES` | How much more a patient gets when they ask for it, 15, and how often, 2; 0 to 720 and 0 to 10. 0 in either turns it off |
| `OPENPMS_WEB_COPIES` | The folder for the copies of the schedule. Without it there are none. Which day it is there the web server knows by the practice's time zone and the system's list of them (package `tzdata`) |
| `OPENPMS_WEB_COPIES_KEY` | Needed with it: a file of 32 bytes, the key that the copies are locked with. It comes from the system's key store: with systemd `LoadCredentialEncrypted=copies-key:...`, and here `%d/copies-key` |
| `OPENPMS_WEB_COPIES_END_WITH_SESSION` | `yes` for shared computers: a person's copy is thrown away with their last session. `no` if nothing is said |
| `OPENPMS_WEB_HELPERS` | Only in a program built with the feature `helper`: the file with the pairings of helpers, which the server writes. Without it no helper can come in. Needs HTTPS |
| `OPENPMS_WEB_FONTS` | The folders with the fonts for papers, with `:` between them. If nothing is said, those of Ubuntu's packages `fonts-liberation` and `fonts-crosextra-carlito`. A practice's own fonts go into a folder that is added here |
| `OPENPMS_WEB_PRINT_SYSTEM` | The print system (CUPS) of this computer, `127.0.0.1:631` if nothing is said |
| `OPENPMS_WEB_SCAN_MB`, `OPENPMS_WEB_SCANS_MB` | How much one scan and all scans may hold in memory; 128 and 512 if nothing is said |

**Against the API's trial server:** build the page (`npm run build` in `web`), then `cargo run -p web-server --features trial`. Only with `trial` can one sign in, by choosing one of the
made-up users, without a password. Such a program says so when it starts, and is never given to anybody.
With `OPENPMS_WEB_PAGE=<the folder web/dist>` such a program shows the page of that folder, so that a page that was built anew is there without building the program again.
With `OPENPMS_WEB_OPERATIONS=<crates/web-server/operations.tsv>` it takes the list of operations from that file, for a page that asks new ones. Any other program has the list that was built in, whatever is set.

**Limits:** 800 connections open at once, 200 from one address, which doesn't count for a proxy in front; 10 seconds for the beginning of HTTPS. What is above is closed, and the log says so.

**The log** is the program's output, one line of JSON for each request: number, method, operation, user's number, status, time. Never an address, a name or content. Only the test of a scanner writes down the address that was typed, see above.

## Until the server is there

The page is built against made-up answers in these shapes, with invented people only. The page's side of this contract stands in `web/src/api`: `client.ts` (session, sign-in, requests,
errors) and `live.ts` (the stream, and which answers an event makes old).

## Related

[design.md](design.md) · [ui.md](ui.md) · [helper.md](helper.md) · [plan.md](plan.md#who-has-which-folder)
