# Graphic Reports (`graphs`)

**Address** `/reports/graphs?tab=2` · **size** L · **phase** 6 · [parity.md](../parity.md#reports)

![Graphic Reports: production, income, broken appointments, accounts receivable and new patients](../images/page-graphs.png)

Tabs of graphs, as the practice arranged them (`FormDashboardEditTab`, `DashboardTabCtrl`, `DashboardPanelCtrl`, `GraphQuantityOverTimeFilter`, `GraphQuantityOverTime`). Here `web/src/modules/reports/graphs`.

**Status.** 2027-01-01. Built, with its tests.

## What the window does

| | Rule | Read in |
|---|---|---|
| Tabs | The practice's own, each with its rows and columns. Without any: Practice Defaults, Clinic Defaults (with clinics), Provider Defaults, each with six graphs. They are saved only when somebody presses Save in the setup | `AddDefaultTabs`, `MakeDefaultsPractice`, `MakeDefaultsByGrouping` |
| Production | Completed procedures with the write-offs of capitation, adjustments, the other write-offs; each can be left out. As money, or the number of procedures | `OnGraphGetRawData` |
| Income | What patients paid, and what insurance paid | |
| Accounts Receivable | What is owed at the end of each month: one sum for the whole practice | `DashboardCacheAR` |
| New Patients | By the day of the first completed procedure | `DashboardCacheNewPatient` |
| Broken Appointments | The appointments left on the schedule, or the procedures D9986 and D9987, or the adjustments of one type | `BrokenApptGraphOptionsCtrl` |
| Days | Fifteen quick ranges, or one's own; worked out each day anew. By days, weeks from Sunday, months or years | `GetDatesFromQuickRange`, `FilterData` |
| Series | All together; each provider or clinic; or the largest 1 to 100 (or so many in a hundred) with all others together | `FilterData` |
| Legend | Below, at the left or none. A press on a name takes its series away; no other comes in for it | `OnFilterLegend` |
| Providers' colors | The practice's own; without one, a color of the page, always the same for the same provider | `DashboardCacheProvider` |

**Permissions:** `GraphicalReports`. Without `ReportProdIncAllProviders` the API gives only the rows of one's own provider, the page says so, and accounts receivable isn't asked for.
`GraphicalReportSetup` to arrange; opening the setup is entered in the audit trail.

## Operations

`getDashboardGroup`, `setDashboardGroup` (the dashboard `Default`, as a whole, with its `ETag`), `resetAccountsReceivableMonths`, `logAuditLines`, and `runReport` with `Graph.CompletedProcs`, `Graph.WriteOffs`,
`Graph.Adjustments`, `Graph.PatientPayments`, `Graph.InsurancePayments`, `Graph.AccountsReceivable`, `Graph.NewPatients`, `Graph.BrokenAppointments`, `Graph.BrokenProcs`, `Graph.BrokenAdjustments`.

Each report is run once for a tab, over the days of all graphs that need it. Another tab asks when it opens.

## The page

- **A graph** is a line, columns beside or on each other, or areas on each other, drawn in SVG. Where one points, all values of that day stand. Its menu has **Show as a Table**, Export (for a spreadsheet), Print
  and Refresh.
- **Look at It Another Way** opens the same choices as the setup, for everybody, and counts only until one leaves. In the Windows app Edit does that outside of the setup.
- **Setup** turns the page into what one arranges: the tab's name, rows, columns, tabs; **Add a Graph** in each empty place; in the menu of a graph Edit, Move, Delete, and the row and column it stands in.
  Nothing is saved before **Save**, which saves all tabs for everybody; Cancel brings back what was.
- **Print Page** puts the tab on one sheet that lies.
- On a small screen the graphs stand below each other.

The settings of a graph are kept in the form of the Windows app, so that both show the same; what the page doesn't know in them stays as it was.

## Other than in the Windows app

- Graphs are moved with the menu and not by dragging, and change places with the one that stands there.
- A row, a column or a tab can be deleted with what is in it, after a question. The old window wants it emptied first.
- Accounts receivable by year shows what was owed at the end of the year. The old window adds up the twelve months. By days or weeks it shows months.
- Of a print, margins and size are chosen in the browser's print window.
