// SPDX-License-Identifier: AGPL-3.0-or-later
// The area Manage for the made-up web server (dev/world.mjs).
import { File, pass, refuse, routes } from "../../../../dev/world.mjs";
import { makeAccounting } from "./accounting.mjs";
import { makeAlerts } from "./alerts.mjs";
import { types } from "./card.mjs";
import { makeCertifications } from "./certifications.mjs";
import { makeClock } from "./clock.mjs";
import { makeKiosks } from "./kiosks.mjs";
import { makeMaintenance } from "./maintenance.mjs";
import { buttons, elements, makeMessages } from "./messages.mjs";
import { makePostcards } from "./postcards.mjs";
import { categories, makeSupplies } from "./supplies.mjs";

const two = (number) => String(number).padStart(2, "0");
/** The practice's time as the API writes it, with its offset. */
function now() {
  const at = new Date();
  const local = at.toLocaleString("sv-SE", { timeZone: "America/Los_Angeles" }).replace(" ", "T");
  const ahead = Math.round((Date.parse(`${local}Z`) - at.getTime()) / 60_000);
  const size = Math.abs(ahead);
  return `${local}${ahead < 0 ? "-" : "+"}${two(Math.floor(size / 60))}:${two(size % 60)}`;
}
const made = {
  Employees: [],
  PayPeriods: [],
  Defs: [...types, ...categories],
  ForkSettings: [],
  Programs: [{ ProgramNum: 871, ProgName: "PostcardMania", ProgDesc: "PostcardMania", Enabled: true }],
  SigElementDefs: elements,
  SigButDefs: buttons,
};

export const owns = ["Employees"];
export const rights = [
  "ManageModule",
  "TimecardsEditAll",
  "TimecardDeleteEntry",
  "InventoryAdjust",
  "SupplierEdit",
  "EquipmentSetup",
  "EquipmentDelete",
  "MaintenanceSetup",
  "MaintenanceRecord",
  "Accounting",
  "AccountingCreate",
  "AccountingEdit",
  "Advertising",
  "CertificationSetup",
  "CertificationEmployee",
];
export const lists = () => ({
  ...made,
  Prefs: [
    { PrefName: "ClockEventAllowBreak", ValueString: "1" },
    { PrefName: "TimecardSecurityEnabled", ValueString: "1" },
    { PrefName: "ADPCompanyCode", ValueString: "EX" },
    { PrefName: "PayPeriodIntervalSetting", ValueString: "1" },
  ],
});
export const looks = [
  "/manage",
  "/time-cards/1",
  "/time-cards/1?view=breaks",
  "/time-cards",
  "/supplies",
  "/supplies?tab=orders&order=52",
  "/supplies?tab=count",
  "/supplies?tab=awaiting",
  "/supplies?tab=suppliers",
  "/equipment",
  "/alerts",
  "/maintenance",
  "/maintenance?history=all",
  "/accounting",
  "/accounting?account=1",
  "/postcards",
  "/certifications?employee=1",
  "/kiosk",
];
const openRow = (words) =>
  `(() => { const one = [...document.querySelectorAll('[role="row"]')].find((row) => row.textContent.includes("${words}")); [...(one?.children ?? [])].find((cell) => !cell.matches("[data-check]") && !cell.querySelector("input, button, [data-check]"))?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); return Boolean(document.querySelector("aside h2")); })()`;
const press = (words) =>
  `(() => { const one = [...document.querySelectorAll("button")].find((one) => one.textContent === "${words}"); one?.click(); return Boolean(one); })()`;
export const opened = [
  { name: "accounting-entry", address: "/accounting?account=1", steps: [openRow("Card paid")] },
  {
    name: "accounting-reconcile",
    address: "/accounting?account=1",
    steps: [press("Reconcile"), press("Add"), `Boolean(document.querySelector("aside table"))`],
  },
  {
    name: "maintenance-record",
    address: "/maintenance?item=1",
    steps: [press("Record"), `Boolean(document.querySelector("aside ol"))`],
  },
  {
    name: "maintenance-item",
    address: "/maintenance?item=1",
    steps: [
      press("Edit Item"),
      `Boolean([...document.querySelectorAll("aside button")].find((one) => one.textContent === "Add a step"))`,
    ],
  },
  { name: "alerts-details", address: "/alerts", steps: [openRow("Claims were rejected")] },
  { name: "time-card-event", address: "/time-cards/1", steps: [openRow("Forgot to clock in")] },
  { name: "time-card-adjust", address: "/time-cards/1", steps: [openRow("Agreed")] },
  {
    name: "manage-clock",
    address: "/manage",
    steps: [
      `[...document.querySelectorAll("button")].find((one) => one.getAttribute("aria-haspopup") === "menu" && one.title)?.click() ?? true`,
      `(() => { const one = [...document.querySelectorAll('[role="menuitem"]')].find((one) => one.textContent.includes("Clock In")); one?.click(); return Boolean(one); })()`,
      `Boolean([...document.querySelectorAll("aside h2")].find((one) => one.textContent === "Time Clock"))`,
    ],
  },
];

export function begin({ change }) {
  const clock = makeClock({ now, refuse, change });
  const messages = makeMessages({ now, refuse, change });
  const store = makeSupplies({ now, refuse, change });
  const alerts = makeAlerts({ now, refuse, change });
  // The names of any records are told by the module that asks for most of them.
  const { "POST /records/Names": _, ...alertRoutes } = alerts.routes;
  const certifications = makeCertifications({ now, refuse, change });
  made.Defs = [...types, ...categories, ...certifications.lists.Defs];
  const kiosks = makeKiosks({ now, refuse, change });
  const postcards = makePostcards({ now, refuse });
  const accounting = makeAccounting({ now, refuse, change });
  const maintenance = makeMaintenance({ now, refuse, change, file: (type, bytes) => new File(type, bytes) });
  // Of the settings only those of maintenance are here.
  const settings = Object.entries(maintenance.settings).map(([name, give]) => [
    name,
    (asked) => (asked.query.get("Part") === "Maintenance" ? give(asked) : pass),
  ]);
  made.ForkSettings = store.lists.ForkSettings;
  made.Employees = clock.rows;
  made.PayPeriods = clock.cards.periods;
  const answer = routes(
    Object.fromEntries(
      Object.entries({
        ...clock.routes,
        ...messages.routes,
        ...store.routes,
        ...alertRoutes,
        ...maintenance.routes,
        ...accounting.routes,
        ...postcards.routes,
        ...certifications.routes,
        ...kiosks.routes,
        ...Object.fromEntries(settings),
      }).map(([name, give]) => [name, (asked) => give({ ...asked, ifMatch: asked.request.headers["if-match"] })]),
    ),
  );
  return async (asked) => {
    const made = await answer(asked);
    return (
      made && {
        ...made,
        etag: [store, maintenance, accounting, certifications]
          .map((part) => part.etagFor(asked.name, made.body))
          .find(Boolean),
      }
    );
  };
}
