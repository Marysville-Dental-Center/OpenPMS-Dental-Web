// SPDX-License-Identifier: AGPL-3.0-or-later
// Reports for the made-up web server (dev/world.mjs).
import { routes } from "../../../../dev/world.mjs";
import { claimLists, makeClaims } from "./claims.mjs";
import { udsSetup } from "./files.mjs";
import { graphReports, runGraph } from "./graphs.mjs";
import { labelPeople, slips, supplyUsage } from "./own-lists.mjs";
import { displayReports } from "./reports.mjs";
import { definitionList, payTypes, run } from "./runs.mjs";

export const rights = [
  "Reports",
  "UpdateCustomTracking",
  "NewClaimsProcNotBilled",
  "Accounting",
  "UserQuery",
  "ChartModule",
  "PatientDOBView",
  "GraphicalReports",
  "GraphicalReportSetup",
  "ReportProdIncAllProviders",
];
export const lists = {
  ...claimLists,
  DisplayReports: displayReports,
  Defs: [...payTypes, ...claimLists.Defs],
  Prefs: [
    { PrefName: "ClearinghouseDefaultDent", ValueString: "1" },
    { PrefName: "UdsPlusDentalLineCodes", ValueString: udsSetup },
  ],
};
export const looks = [
  "/reports",
  "/reports?view=favorites&from=2026-12-01&to=2026-12-31",
  "/reports/payments?from=2026-12-01&to=2026-12-31",
  "/reports/production-and-income?View=Annual&from=2026-01-01&to=2026-12-31",
  "/reports/aging",
  "/reports/outstanding-insurance-claims",
  "/reports/procedures-not-billed-to-insurance",
  "/reports/claims-not-sent",
  "/reports/unfinalized-insurance-payments",
  "/reports/treatment-finder",
  "/reports/payment-plans-overcharged",
  "/reports/referred-procedure-tracking",
  "/reports/eras-automatically-processed",
  "/reports/balance-sheet",
  "/reports/general-ledger",
  "/reports/profit-and-loss",
  "/reports/supply-usage",
  "/reports/supply-usage?by=code",
  "/reports/routing-slips",
  "/reports/patients-raw?Fields=LName,FName,Guarantor,LastVisit",
  "/reports/referrals-raw",
  "/reports/patient-list",
  "/reports/birthdays",
  "/reports/graphs",
  "/reports/graphs?tab=2",
  "/reports/uds-plus",
  "/reports/eligibility-file",
  "/reports/encounter-file",
  "/reports/labels?tab=birthdays",
  "/reports/labels?tab=insurance",
  "/reports/labels?tab=custom",
];

const pressFor = (words, found) => [
  `(() => {
    if (!document.querySelector(${JSON.stringify(found)}))
      [...document.querySelectorAll("main button")].find((one) => one.textContent === "${words}")?.click();
    return Boolean(document.querySelector(${JSON.stringify(found)}));
  })()`,
];

export const opened = [
  {
    name: "The claims of an ERA",
    address: "/reports/eras-automatically-processed",
    steps: [
      `(() => {
        const mark = (list, text) => {
          const rows = [...document.querySelectorAll('[role=grid][aria-label="' + list + '"] [role=row]')];
          const cell = rows.find((one) => one.textContent.includes(text))?.querySelector("[role=gridcell]");
          cell?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "mouse", button: 0 }));
        };
        if (!document.querySelector('[role=grid][aria-label="Claims of this ERA"]')) mark("ERAs Automatically Processed", "(3)");
        else mark("Claims of this ERA", "20");
        return Boolean(document.querySelector('[role=grid][aria-label="Claims of this ERA"] [aria-selected=true]'));
      })()`,
    ],
  },
  {
    name: "Arranging the graphs",
    address: "/reports/graphs",
    steps: pressFor("Setup", 'section[aria-label="Arranging the graphs"]'),
  },
  {
    name: "What was wrong in a file for Arizona",
    address: "/reports/eligibility-file",
    steps: pressFor("Save File", '[role="grid"]'),
  },
  {
    name: "The conditions of a list of one's own",
    address: "/reports/patients-raw",
    steps: [
      `(() => {
        const press = (words) => [...document.querySelectorAll("button")].find((one) => one.textContent === words)?.click();
        if (!document.querySelector("[data-panel]")) press("Choices");
        else press("Add a condition");
        return Boolean(document.querySelector("[data-panel] fieldset select"));
      })()`,
    ],
  },
];

const before = (today, count) =>
  new Date(Date.parse(`${today}T00:00:00Z`) - count * 86_400_000).toISOString().slice(0, 10);

/** ERAs that were posted by themselves; those of the billing's made-up list open. */
function makeEras(today) {
  const approved = new Set([702]);
  const era = (EtransNum, count, PatientName, AutoProcessed, InsPaid, Sums) => ({
    EtransNum,
    DateTimeTrans: `${before(today, count)}T04:10:00-08:00`,
    PayerName: count % 2 ? "Example Dental Plan" : "Sample Insurance",
    PatientName,
    Status: "Finalized",
    AutoProcessed,
    InsPaid,
    UnknownAmounts: [],
    Unreadable: null,
    Note: "",
    ClinicNums: [],
    Sums,
  });
  const all = [
    era(700, 1, "(3)", "FullAutoComplete", 512.4, {
      InsPayEst: 540,
      InsPayAmt: 512.4,
      WriteOffEst: 80,
      WriteOff: 96.1,
    }),
    era(701, 2, "Mockup, Ada", "SemiAutoIncomplete", 98, { InsPayEst: 98, InsPayAmt: 98, WriteOffEst: 0, WriteOff: 0 }),
    era(702, 3, "Stencil, Dan", "FullAutoComplete", 210, {
      InsPayEst: 200,
      InsPayAmt: 210,
      WriteOffEst: 40,
      WriteOff: 30,
    }),
  ];
  return {
    "GET /etrans835s/AutoProcessed": ({ given }) => ({
      Items: all
        .map((one) => ({ ...one, IsApproved: approved.has(one.EtransNum) }))
        .filter((one) => !one.IsApproved || given.Acknowledged)
        .filter((one) => !given.CarrierName || one.PayerName.toLowerCase().includes(given.CarrierName.toLowerCase())),
      ItemsNext: null,
    }),
    "POST /etranss/AcknowledgeEras": ({ given }) => {
      for (const number of given.EtransNums) approved.add(number);
    },
  };
}

const referred = (today, withDone) => {
  const one = (RefAttachNum, PatNum, LName, FName, ReferralLName, CodeNum, count, more) => ({
    RefAttachNum,
    PatNum,
    LName,
    FName,
    MiddleI: "",
    Preferred: "",
    ReferralLName,
    ReferralFName: "Alex",
    ReferralMName: "",
    CodeNum,
    RefDate: before(today, count),
    DateProcComplete: null,
    RefToStatus: "Scheduled",
    Note: "",
    ...more,
  });
  const all = [
    one(1, 912, "Mockup", "Ada", "Specimen", 1, 20, { Note: "They call when it is done." }),
    one(2, 915, "Stencil", "Dan", "Trial", 2, 12, { RefToStatus: "Complete", DateProcComplete: before(today, 2) }),
  ];
  return all.filter(({ DateProcComplete }) => withDone || !DateProcComplete);
};

export function begin({ today }) {
  const claims = makeClaims(today);
  return routes({
    ...claims.routes,
    "GET /reports": () => definitionList(),
    ...Object.fromEntries(
      definitionList().Items.map(({ Report }) => [
        `POST /reports/${Report}/Run`,
        ({ given }) => run(Report, given, today, claims),
      ]),
    ),
    ...Object.fromEntries(
      graphReports.map((Report) => [`POST /reports/${Report}/Run`, ({ given }) => runGraph(Report, given, today)]),
    ),
    // Nothing of one's own: the tabs that every practice has.
    "GET /dashboardlayouts/Groups/Default": () => ({ Items: [] }),
    "GET /supplyledgers/UsageReport": ({ given }) => supplyUsage(given.GroupBy),
    "POST /patients/ForLabels": () => ({ Items: labelPeople, HasMore: false }),
    "POST /sheets/FillMany": ({ given }) => slips(given.AptNums),
    "POST /ehrmeasureevents": ({ given }) => ({ EhrMeasureEventNum: 1, ...given }),
    "POST /audit/trail/Printing": () => undefined,
    ...makeEras(today),
    "GET /refattaches/ProcTrack": ({ given }) => {
      const Items = referred(today, given.WithCompleted);
      return { Items, Count: Items.length, Next: null };
    },
  });
}
