# About (`about`)

**Address** `/about` · **size** S · **seen in** phase 0, **complete in** phase 6 · [parity.md](../parity.md#shell)

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/me`), but for what stands [at the end](#what-is-missing).

Which version runs, whether everything is there, how fast it is, and the licenses. Files in `OpenPmsDental/Forms/` of the Windows app.

## What it shows

| | Rule | Read in |
|---|---|---|
| Versions | This web app, the API, the database, and the Windows app with the day of its last update; earlier versions on request | `FormAbout`, `FormUpdateHistory` |
| This computer | Its name, and whether the helper is connected | `FormAbout` |
| Is everything there? | The server and what it depends on, each in words | New |
| Speed | The time of a small question, 1 to 1000 times (10 at first): average, shortest, longest. Then a larger answer, without the time of the round trip | `FormTestLatency` |
| Requests of this page | Which operations this page has asked, how often, how long they took and how large they were, as the browser measured it | Payload Monitor, Query Monitor |
| Measures for support | The same with the versions, as a text that one can read before it is copied or saved as a file | `FormAbout`, `butDiagnostics_Click` |
| Licenses | The copyright lines, a link to the source, and the notices, the AGPL and the GPL, each read when somebody asks for it | `FormLicense` |

**Nothing of a patient.** Of a request only the name of its operation is kept, never its address, in which a patient's number may stand. The text for support has no name of a user or of the computer.

## Operations

`getCapabilities`, `getHealth`, and for the larger answer of the measure `getReferenceData`.

## Differs from the window, on purpose

| What | Why |
|---|---|
| No names of the database server, its service and its database | The API doesn't tell them to a page |
| No update is installed or published here | That is the work of whoever looks after the server |
| The diagnostics have no preferences and no selected patient | They go out of the practice, so there is as little in them as possible |

## What is missing

| What | Why |
|---|---|
| Whether there is a newer version of the web app | Nothing tells the page yet |
| The licenses of the packages in the page | The build doesn't collect them yet |

**Tablet** and **phone:** the same, below each other.

## Related

[me.md](me.md) · [this-computer.md](this-computer.md)
