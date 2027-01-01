# Ortho Chart

Id `ortho-chart`, address `/patients/{PatNum}/ortho`, phase 7, size L. It belongs to the patient's Chart. Parts and words as in [ui.md](../ui.md).

Read from the Windows app: `OpenPmsDental/Forms/FormOrthoChart.cs` with its part `Reads`, `FormOrthoHardwareAdd`, `FormOrthoHardwareEdit`, `FormOrthoRxSelect`,
`FormAuditOrtho`, `FrmOrthoChartAddDate`, and the tab Ortho in `ControlChart.cs`.

**Status.** Built, in `web/src/modules/ortho`. Not there: signing on a signature pad; Setup, whose page is
[Display fields](../parity.md#the-places).

| File | What |
|---|---|
| `visits.ts` | The practice's tabs and fields, which rows a tab shows, what was typed, who may change a row, what is saved |
| `useLock.ts` | Who has the chart: taking it, losing it, leaving it |
| `useVisits.ts` | The rows with what was typed, the save, and what becomes of both when somebody takes control |
| `OrthoChart.tsx`, `VisitTable.tsx`, `SignCard.tsx`, `Cards.tsx` | The page, the table, the signature, what stands beside it |
| `AuditTrail.tsx`, `Paper.tsx` | Who changed what; the tab on paper |
| `hardware/` | The teeth with their hardware, the list, adding, changing, copying |

What is on the teeth besides treatment (missing, primary and moved teeth, hardware) is made in `web/src/app/picking/marks.ts`, for this page and the Chart.

## The visits

- **Tabs and fields are the practice's own** (`orthocharttabs`, `orthocharttablinks`, display fields of the kind Ortho Chart), in its order, with its widths and headings. A field with a
  pick list is chosen from; **Provider** and **Signature** aren't typed.
- **One types into the table.** Tab goes through the fields of a row; the arrows up and down, and Enter, go to the same field of the next row; Shift and Enter begins a new line. A long
  text makes its row higher; nothing is cut off.
- **Which rows show:** those with something on this tab, in the chosen range of dates, in the order of their time. Today's row shows on each tab.
- **A row that isn't saved says so:** *Unsaved*, *Signed, unsaved* or *Deleted, not saved*. What was typed stays from tab to tab. **Undo Changes** in a row's "…" takes it back.
- **Today has a row by itself** for whoever has the chart, with the patient's primary provider. It is stored once something stands in it.
- **Add Row:** a day, a time if it matters, and a provider.
- **Under "…":** Auto Note into the field where one was (not into a pick list), Range of Dates, Print, Audit Trail, Setup.
- **Beside it:** the figures of the treatment (preference `OrthoCaseInfoInOrthoChart`), and the practice's own patient fields that show here. Whoever has
  the chart changes them where they stand, with the shared part (`app/fields`).

**Delete** takes what stands on this tab. Only when nothing is left on the other tabs the whole row goes. It asks first, and is done with Save.

### Who may change a row

*Ortho Chart Edit (full)*, or *Ortho Chart Edit (same user, signed)* for a row that one has entered oneself or nobody has signed, each up to its date limit. Delete needs the first.
Without either the page is only for reading, and takes nothing. The API decides.

### Signatures

For the row one is in, with the shared box. What is typed afterwards takes away what was just drawn. A signature of somebody else isn't written over by chance: **Change User** comes
first. That person's name stands at the row they have signed, and at no other. Where only providers sign (`NotesProviderSignatureOnly`) the box says so.

Whether a stored signature still fits its row comes with the server after 1.0.0 (`IsSignatureValid`): *Signed*, or *Signed, but changed since*. An earlier one doesn't say it; the page
then says *Signed* and, below the table, that it can't tell more.

## Two people at one chart

One person has the chart at a time (`getOrthoChartLock`, `setOrthoChartLock`).

| When | What happens |
|---|---|
| Nobody has it | Whoever opens it has it |
| Somebody has it | One reads. *Locked by*, with **Take Control** |
| One's own other window has it | The same. It is told first (`SameUserTakeover`), so that it saves |
| **Take Control** | It is looked up once more who has it; if that is somebody else than was shown, one is told and nothing is taken. Then it is taken, and for 5.5 seconds the other one saves; then the rows are read and can be typed into |
| Somebody takes it from us | What was typed is saved at once (`TakenOver`), and one is told. If that is refused, it stays in the table as *Unsaved*, and can be saved after **Take Control** |
| Whoever had it leaves | *Locked by: Nobody*. It isn't taken by itself: of several who wait, all would |
| One leaves the page | It is free again. What isn't saved is asked about before |

The page hears `patientnote.updated`, and asks every four seconds as well, like the Windows app, which has 5.5 seconds for its part too.

**A save without an answer** is settled before anything else is saved. When the rows, read again, show all of it, it was done, and the page says so. Otherwise the next save, by
**Save** or because somebody takes control, first sends the same once more, with the same key, which the API does only once; then what was typed since goes into the rows that there are. So
no visit stands there twice. Saves go one after the other: when somebody takes the chart while one is on its way, what came of it is known first.

A window that is closed or loaded anew gives the chart back too (`giveBack`). When nobody hears that, as when the computer is switched off, the chart stays with its user until
somebody takes control. A page gives back only what it holds by all it knows: once it has heard that somebody else may have the chart, never, as that would take it from them.

## Audit Trail

Under "…", beside the page. The newest entries first, of all visits or of those that one chooses, each with its time, user, permission and text. What was changed in the patient's own fields belongs to no
visit and stands by itself below. 1,000 entries come at once, older ones when one asks for them. Who may read the whole Audit Trail has a link to that of the patient.

## The hardware

- **The teeth of one exam day,** with brackets, wires and elastics in the colors of their kinds; only the sides one sees, as in the ortho mode of the Windows app. The last three days
  stand side by side, all of them in a list. Show Graphics, Show Hidden.
- **Teeth are written** in Palmer's way where the practice uses American numbers: UR6. Otherwise in the practice's numbers.
- **The list:** type, teeth, description, note. Like brackets with the same note stand in one row; **Each bracket** shows them one by one.
- **Add Single:** first the teeth, then one or more kinds. Before it is added the page says what becomes of the teeth: a bracket on each, a wire from the first to the last of each arch,
  an elastic over all. **Prescriptions** bring their own teeth. Both are entered with today's date.
- **Copy to Today** enters the marked pieces, or all that show, again with today's date. It asks first, in the words of the Windows app: "Copy the 12 items shown for 12/01/2026 to today?", with words of their own for the marked ones and for a single one.
- **Edit** (double click, or "…"): date, teeth, note, hidden. **Hide** and **Unhide** can be undone; **Delete** asks.

**It asks before adding** when an earlier exam is there and nothing was copied to today yet, and when another day than today shows. Before copying it says if today has hardware already.

## What it reads and saves

| Operation | For |
|---|---|
| `getChartModule` with `Specialty`, through `useOpening` | The opening of the patient, once |
| `getOrthoChartWindow` with `Ortho` | Rows, who has the chart, the patient's fields, the figures of the treatment |
| `getOrthoChartLock`, `setOrthoChartLock` | Who has it; taking and freeing it |
| `saveOrthoChart` | Of each changed row the changed cells; rows deleted; signatures; `TakenOver` |
| `getChartModule` with `ToothChart` and `Ortho` | The teeth and all hardware. No second opening |
| `addOrthoHardwares`, `setOrthoHardwaresHidden`, `deleteOrthoHardwares`, `getOrthoHardware`, `updateOrthoHardware` | The hardware; a change with `If-Match` |
| `createPatField`, `updatePatField`, `deletePatField`, `getPatField` | The patient's own fields |
| `getRecordAuditTrail` with `OrthoChart`, `logPrinting` with `OrthoChart` | Audit Trail; Print |

`startOrthoChartDay` isn't used: today's row is made with the save, so none is left empty when a browser is closed.

## Where each old function went

| Windows app | Here |
|---|---|
| Tabs of the practice, the grid | Tabs, the table |
| Hardware grid and its buttons in the Chart's tab Ortho | The tab **Hardware**. The Chart's tab Ortho shows what there is, and leads here |
| Add, with Today and Now | **Add Row** |
| Auto Note, Delete, Audit Trail, Print, Date Range, Setup | "…" |
| Signature box, Change User | Below the table |
| Patient fields, ortho figures | Beside the table |
| Take Control, *Locked by* | The line above the table |
| Close, which asks about what isn't saved | The same when one leaves the page |

## What is missing

Whether a row's signature still fits what stands in it: with the server after 1.0.0. O2 in [the missing operations](../parity.md#operations-that-are-missing).

## Related

- [Chart](chart.md), the page it belongs to
- [Perio Chart](perio.md)
