// SPDX-License-Identifier: AGPL-3.0-or-later
// The area Manage for the made-up web server (dev/world.mjs).
import { refuse, routes } from "../../../../dev/world.mjs";
import { makeAlerts } from "./alerts.mjs";
import { types } from "./card.mjs";
import { makeClock } from "./clock.mjs";
import { buttons, elements, makeMessages } from "./messages.mjs";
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
];
const openRow = (words) =>
  `(() => { const one = [...document.querySelectorAll('[role="row"]')].find((row) => row.textContent.includes("${words}")); one?.firstElementChild.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); return Boolean(document.querySelector("aside h2")); })()`;
export const opened = [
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
  made.ForkSettings = store.lists.ForkSettings;
  made.Employees = clock.rows;
  made.PayPeriods = clock.cards.periods;
  const answer = routes(
    Object.fromEntries(
      Object.entries({ ...clock.routes, ...messages.routes, ...store.routes, ...alertRoutes }).map(([name, give]) => [
        name,
        (asked) => give({ ...asked, ifMatch: asked.request.headers["if-match"] }),
      ]),
    ),
  );
  return async (asked) => {
    const made = await answer(asked);
    return made && { ...made, etag: store.etagFor(asked.name, made.body) };
  };
}
