// SPDX-License-Identifier: AGPL-3.0-or-later
// Invented rows for Graphic Reports, and what a practice has arranged, for the made-up web server and the tests.

const addDays = (day, count) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
/** Looks like chance and is always the same. */
const some = (at, most) => ((at + 3) * 7919) % most;
const column = (text) => {
  const [Key, Kind] = text.split(":");
  return { Key, Kind, IsList: false, IsSum: false, IsMasked: false };
};
const of = "Date:Date ProvNum:Provider ClinicNum:Clinic";
/** For each report its columns, and what stands in a row after the day, the provider and the clinic. */
const made = {
  CompletedProcs: [`${of} Amount:Money Count:Count`, (at) => [400 + some(at, 2400), 1 + (at % 9)]],
  WriteOffs: [`${of} IsCapitation:YesNo Amount:Money`, (at) => [at % 11 === 0, -some(at, 400)]],
  Adjustments: [`${of} Amount:Money`, (at) => [60 - some(at, 200)]],
  PatientPayments: [`${of} Amount:Money`, (at) => [120 + some(at, 900)]],
  InsurancePayments: [`${of} Amount:Money`, (at) => [200 + some(at, 1300)]],
  NewPatients: [`${of} Count:Count`, (at) => [1 + (at % 2)], 5],
  BrokenAppointments: [`${of} Count:Count`, (at) => [1 + (at % 2)], 4],
  BrokenProcs: [`${of} ProcCode:Text Amount:Money Count:Count`, (at) => [at % 3 ? "D9986" : "D9987", 50, 1], 6],
  BrokenAdjustments: [`${of} AdjType:Definition Amount:Money Count:Count`, () => [9311, 45, 1], 9],
};

const weekday = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** What `runReport` answers for a graph. `people`: how many providers work. */
export function runGraph(Report, { DateFrom = "", DateTo = "9999-12-31" }, today, people = 3) {
  const name = Report.replace("Graph.", "");
  const to = DateTo < today ? DateTo : today;
  // No practice has more than some years of it.
  const from = DateFrom < addDays(today, -800) ? addDays(today, -800) : DateFrom;
  const Rows = [];
  let Key = "Days";
  let columns;
  if (name === "AccountsReceivable") {
    Key = "Months";
    columns = "Date:Date Balance:Money InsEst:Money";
    for (let day = `${from.slice(0, 7)}-01`; day <= to; ) {
      const next = `${addDays(day, 32).slice(0, 7)}-01`;
      Rows.push([addDays(next, -1), 61_000 + Rows.length * 900 + some(Rows.length, 3000), 20_000]);
      day = next;
    }
  } else {
    const [all, row, every = 1] = made[name];
    columns = all;
    let at = 0;
    for (let day = from; day <= to; day = addDays(day, 1)) {
      if ([0, 6].includes(weekday(day))) continue;
      at += 1;
      if (at % every > 0) continue;
      for (let one = 0; one < people; one++)
        if (every === 1 || at % people === one) Rows.push([day, one + 1, 1 + (one % 2), ...row(at * 7 + one * 31)]);
    }
  }
  const Columns = columns.split(" ").map(column);
  return {
    RunId: `made-up-${name}`,
    Report,
    State: "Succeeded",
    Ahead: null,
    Done: null,
    Total: null,
    DateTimeAsOf: `${today}T17:12:00Z`,
    Error: null,
    Used: {
      DateFrom,
      DateTo,
      AsOf: null,
      ClinicNums: null,
      IsAllClinics: true,
      ProvNums: null,
      IsAllProviders: true,
      PatNums: null,
      Text: null,
      Options: {},
      IsCopy: false,
    },
    Tables: [{ Key, Columns, Rows, RowsNext: null, Count: Rows.length, Sums: {}, GroupBy: null, Groups: [] }],
    Totals: [],
    Notes: [],
  };
}
export const graphReports = [...Object.keys(made), "AccountsReceivable"].map((name) => `Graph.${name}`);

/** One cell as the Windows app stores it, with a member that only it knows. */
export const cell = (CellRow, CellColumn, CellType, graph, filter = {}) => ({
  CellRow,
  CellColumn,
  CellType,
  CellSettings: JSON.stringify({
    GraphJson: JSON.stringify({
      Title: "Income",
      SubTitle: "",
      QtyType: 0,
      SeriesType: 3,
      GroupByType: 2,
      LegendDock: 0,
      BreakdownPref: 1,
      BreakdownVal: 1,
      QuickRangePref: 14,
      ...graph,
    }),
    FilterJson: JSON.stringify({ CurGrouping: 0, HQGrouping: 0, ...filter }),
  }),
  LastQueryTime: null,
  LastQueryData: "",
  RefreshRateSeconds: 0,
});

/** The tabs of a practice that has changed the usual ones. */
export const ownTabs = () => ({
  Items: [
    {
      DashboardLayoutNum: 1,
      UserNum: null,
      UserGroupNum: null,
      DashboardTabName: "Income by provider",
      DashboardTabOrder: 0,
      DashboardRows: 2,
      DashboardColumns: 2,
      DashboardGroupName: "Default",
      Cells: [
        cell(
          0,
          0,
          "IncomeGraph",
          { Title: "Income by provider", SeriesType: 11, BreakdownPref: 2, BreakdownVal: 2 },
          { IncludePaySplits: true, IncludeInsuranceClaims: true },
        ),
        cell(
          0,
          1,
          "ProductionGraph",
          { Title: "Production, each", LegendDock: 1, BreakdownPref: 0 },
          { IncludeCompleteProcs: true, IncludeAdjustements: false, IncludeWriteoffs: true },
        ),
        cell(1, 1, "AccountsReceivableGraph", { Title: "What is owed", QuickRangePref: 6, SeriesType: 10 }),
      ],
    },
  ],
});
