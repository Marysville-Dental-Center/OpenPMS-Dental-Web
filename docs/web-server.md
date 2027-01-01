# What the page and the web server say to each other

**What this is.** The contract between the page in the browser and the web server: addresses, session, errors, live changes, and what the page is given at
the start. Both sides are built against this page. Why it is so: [design.md](design.md#2-architecture).

**Status.** 2026-12-31, first version. Nothing of it is built. Who changes something here tells the other side first. What the page gets from the API itself stands in the
[API's specification](https://github.com/Marysville-Dental-Center/OpenPMS-Dental-API); its names and shapes are used as they are, and types are generated from it.

## Addresses

| Address | What |
|---|---|
| `/app/...` | The web server's own requests, below |
| `/api/v1/...` | Passed on to the API, if the operation is on the list and the person is signed in. Path, query, body and answer are the API's |
| `/assets/...`, other names with a dot | Files of the page |
| `/healthz` | Is it running |
| Everything else | The page. Its addresses ([ui.md](ui.md)) are its own matter |

**The list of operations** is `web/src/api/operations.txt`, one `operationId` in each line, in order of the alphabet. Whoever needs a new one adds the line and runs `tools/api_types.py`,
which makes the types of the page and the web server's list. What isn't on it is answered with 404 `operation_not_allowed`.

## Session

| Request | Body | Answer |
|---|---|---|
| `GET /app/session` | | 200 `Session`, or 401 `not_signed_in` |
| `GET /app/signin` | | 200: which ways in there are, `{ "Ways": ["Windows", "Form", "Trial"], "IsNameTyped": false, "Users": [{ "UserNum": 3, "UserName": "Front Desk" }] }`. `Trial` exists only in test builds |
| `GET /app/signin/windows` | | 200 `Session`, or 401 when the browser has no Windows account to show. The page asks once and then shows the form |
| `POST /app/signin` | `{ "UserName": "...", "Password": "..." }` | 200 `Session`; 401 `sign_in_failed`; 423 `locked_out` with `Retry-After` |
| `POST /app/signin/trial` | `{ "UserNum": 3 }` | 200 `Session`. Test builds only |
| `POST /app/signout` | | 204 |
| `POST /app/active` | | 204. Somebody typed, clicked or touched. At most once a minute |

`Session`, which is also **what the page is given at the start**:

```json
{
  "SessionId": "f3c1...",
  "CsrfToken": "9a77...",
  "User": { "UserNum": 3, "UserName": "Front Desk" },
  "EndsAt": "2026-12-31T22:10:00Z",
  "IdleMinutes": 20,
  "Workstation": { "Name": "FRONT-1", "IsShared": false, "HasHelper": false },
  "Version": "0.1.0"
}
```

Then the page asks the API, through the web server: `getAuthMe` (rights), `getCapabilities` (time zone, what this API can do), `getReferenceData` (lists).

- **The password** of `POST /app/signin` is the one of the Windows account. The web server gives it to the practice's directory to be checked and to nobody else: never to the API, never
  into a log, an error text or a file. It is wiped from memory after the check.
- The cookie is the browser's and the server's matter. Scripts can't read it, and the page never sees a token of the API.
- `SessionId` is a number for this sign-in, not a secret. `CsrfToken` is a secret and stays in memory.

**With each request the page sends**

| Header | When |
|---|---|
| `Openpms-Session: <SessionId>` | Always, to `/app` and `/api` |
| `Openpms-Csrf: <CsrfToken>` | With everything but `GET` |
| `Idempotency-Key` | With each save, made when the form opens |
| `If-Match`, `If-None-Match`, `Openpms-Screen` | As the API describes them |
| `Openpms-Background: true` | When the page asks by itself, not because somebody did something |

Other headers are not passed on. Signing in needs `Openpms-Csrf: signin` and the browser's own `Sec-Fetch-Site: same-origin`.

## Errors

All have one form, the API's `Problem` (`application/problem+json`): `status`, `code`, `title`, `detail`, sometimes `errors`. The page branches on `code` only. The API's are
passed on as they are. The web server's own:

| Status | `code` | What the page does |
|---|---|---|
| 401 | `not_signed_in` | Covers the screen, asks for sign-in, keeps what was typed |
| 401 | `session_ended`, with `EndedReason` | The same, and says why |
| 403 | `csrf_failed` | Loads `/app/session` once and tries again; then says so |
| 404 | `operation_not_allowed` | A fault of ours |
| 409 | `another_user` | This tab belongs to somebody who was signed in before. It covers itself |
| 413 | `too_large` | Says the limit |
| 502 | `api_unreachable` | "Open PMS can't reach its server". A save may have been done: send it again only with the same `Idempotency-Key` |
| 504 | `api_timeout` | The same |

No answer at all means the web server or the network is away. Each answer has `Openpms-Request`, a number the page shows with an error.

## Live changes

`GET /app/events?Session=<SessionId>`, a stream for `EventSource`, one for each browser window.

| Event | Data | What the page does |
|---|---|---|
| `open` | `{ "Series": "...", "EventNum": 5012 }` | Begins. Read screens after this |
| `change` | The API's `SystemEvent` | Reads again what it touches, if older than this |
| `position` | `{ "Series": "...", "EventNum": 5020 }`, every 5 seconds | Up to here nothing was missed. Three missing: "Changes may not show", connect again |
| `reset` | | Everything shown is read again |
| `session` | `{ "Is": "Ending", "EndsAt": "..." }`, `{ "Is": "Ended", "EndedReason": "Idle" }` or `{ "Is": "Changed" }` | The quiet bar; the cover; ask for `/app/session` and `getAuthMe` again |
| `version` | `{ "Version": "0.1.1" }` | "A new version is ready", at the next change of page |

After a break the browser sends the last number by itself (`Last-Event-ID`), and the stream goes on from there; a page that opens it anew gives the number in `After`. An event of the API has the API's number as its `id`.

Which screen an event touches is generated from the specification (`x-changed-by`) into `web/src/api/changed-by.ts`.

## Until the server is there

The page is built against made-up answers in these shapes, with invented people only. The page's side of this contract stands in `web/src/api`: `client.ts` (session, sign-in, requests,
errors) and `live.ts` (the stream, and which answers an event makes old).

## Related

[design.md](design.md) · [ui.md](ui.md) · [helper.md](helper.md) · [plan.md](plan.md#who-has-which-folder)
