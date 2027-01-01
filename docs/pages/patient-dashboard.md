# Patient dashboards (`patient-dashboard`)

**Panel** `openPanel("patient-dashboard", { PatNum, SheetDefNum }, { staysOpen: true })` · **size** M · **seen in** phase 7, **complete in** phase 7 · [parity.md](../parity.md#reports)

**Status.** 2027-01-01. Built, with its tests (`web/src/modules/reports/dashboard`), but for what stands [at the end](#what-is-missing).

What a practice wants to see of a patient whatever page is open: a picture, a few lines of text, the appointments, what is left of the insurance. The practice arranges it in the Windows app. Read from the Windows app at 1.0.4: `UserControlDashboard`, `UserControlDashboardWidget`, the controls `Dash…`, `FormDashboardWidgets`, `FormDashboardWidgetSetup`.

## What it shows

Each field of the layout at its place and in its size, and read from the top by those who hear the page. The server takes the facts from the layout, in one answer, and the page asks again by itself when something of the patient changed.

| Field | Rule | Read in |
|---|---|---|
| Text | With its words filled by the server, in the layout's font, size and color. Birth dates and the SSN are masked as on other pages | `DashLabel` |
| Picture | The newest of the field's category | `DashPatPicture` |
| Appointments | The status in words with the color of the progress notes, provider, clinic, day, time, minutes, procedures, notes. Planned ones behind the others, without those that are done. A double click opens the appointment | `DashApptGrid` |
| Individual and family insurance | Of the first two coverages, as of today. What a plan doesn't have stays empty | `DashIndividualInsurance`, `DashFamilyInsurance` |
| Tooth chart | A picture, drawn by the same rules as the Chart (`web/src/app/picking/painting.ts`): referred work and conditions, completed work, and what is planned when there is an active plan; of the ortho hardware the last exam. Who hears the page gets it in words | `DashToothChart` |
| Colors of the tooth chart | The practice's | `DashToothChartLegend` |
| Lines and frames | | `UserControlDashboardWidget:OnPaint` |

A dashboard that somebody may not open is refused by the server, and the panel names the permission `Dashboard Widget`. Only somebody's own ones are to be offered.

## Operations

`getPatientDashboard`, `getSheetDefWhole`, `getDocumentThumbnail`, `getReferenceData`.

## Differs from the windows, on purpose

| What | Why |
|---|---|
| Black text is the color of the page's text | It can be read on a dark page too |
| When it can't be read again, what stood there stays, with a word that it may be older | An empty box looks like nothing to show |

## What is missing

| What | Why |
|---|---|
| Arranging a dashboard, copying one and choosing who may open it | The Windows app does it: a layout of the dashboard arranges its window, and is no paper of the [sheet editor](sheet-editor.md) |
| The dashboard that somebody had open opens again when they sign in | The Windows app keeps it for each user. The page doesn't ask for it yet |
| Words of the clinic somebody works in | The page has no such clinic; the practice's words stand there |

**Tablet:** the panel at the foot. **Phone:** the same; a wide layout moves sideways in itself.

## Related

[sheet-editor.md](sheet-editor.md) · [overview.md](overview.md) · [chart.md](chart.md)
