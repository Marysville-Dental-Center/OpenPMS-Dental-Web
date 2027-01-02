// SPDX-License-Identifier: AGPL-3.0-or-later
// Settings for the made-up web server (dev/world.mjs).
import { byNumber } from "../../../../dev/world.mjs";
import { makeSetup } from "./setup.mjs";

const setup = makeSetup();
/** As they are now. The operatories and views are those of the appointment book, and the made-up practice has no clinics. */
export const lists = () => ({ ...setup.lists, Operatories: [], Clinics: [], ApptViews: [] });
export const rights = [
  "PatientServicesSetup",
  "Setup",
  "DefEdit",
  "SecurityAdmin",
  "BadgeIdEdit",
  "InsPlanChangeAssign",
  "ProviderEdit",
  "SetupWizard",
  "ShowFeatures",
  "ProviderAdd",
  "PatPriProvEdit",
  "ProcCodeEdit",
  "FeeSchedEdit",
  "ProviderFeeEdit",
  "InsPlanEdit",
  "AutoNoteQuickNoteEdit",
  "WorkflowSetup",
  "ReferralAdd",
  "ReferralEdit",
  "CarrierCreate",
  "CarrierEdit",
  "InsCarrierCombine",
  "ProblemDefEdit",
  "MedicationDefEdit",
  "AllergyDefEdit",
  "ClinicEdit",
  "EmailSend",
  "ShowFeatures",
  "TimecardsEditAll",
];
/** The server behind them exchanges HL7 messages itself. */
export const features = [
  ["/hl7msgs", "Hl7Interface"],
  ["/hl7msgs", "Hl7MedLab"],
  ["/preferences", "NetworkScannersAndPrinters"],
];
export const looks = [
  "/setup",
  "/setup/definitions/appt-confirmed",
  "/setup/appointments/operatories",
  "/setup/appointments/appointment-types",
  "/setup/appointments/appointment-views",
  "/setup/appointments/recall",
  "/setup/appointments/confirmations",
  "/setup/appointments/reactivation",
  "/setup/preferences/appointment",
  "/setup/security",
  "/setup/practice",
  "/setup/forms?view=options",
  "/setup/appointments/proc-colors",
  "/setup/wizard",
  "/setup/wizard?step=fee-schedules",
  "/setup/insurance/claim-forms/5601",
  "/setup/appointments/online",
  "/setup/program-links",
  "/setup/display-fields?view=LimitedCustomStatement",
  "/setup/display-fields?view=OrthoChart",
  "/setup/imaging/devices",
  "/setup/imaging/mounts",
  "/setup/imaging/mounts/0",
  "/setup/patients/patient-field-defs",
  "/setup/patients/field-display",
  "/setup/patients/required-fields",
  "/setup/insurance/claim-forms",
  "/setup/insurance/clearinghouses",
  "/setup/insurance/clearinghouse-payers",
  "/setup/insurance/predeterminations",
  "/setup/insurance/insurance-blue-book",
  "/setup/insurance/insurance-categories",
  "/setup/insurance/insurance-filing-codes",
  "/setup/insurance/insurance-verification",
  "/setup/insurance/payer-ids",
  "/setup/account/allocations",
  "/setup/account/default-cc-procedures",
  "/setup/account/dunning-messages",
  "/setup/account/electronic-billing",
  "/setup/account/pay-plan-templates",
  "/setup/notes",
  "/setup/chart/auto-codes",
  "/setup/chart/code-groups",
  "/setup/chart/ortho",
  "/setup/chart/perio",
  "/setup/chart/prescriptions",
  "/setup/chart/procedure-buttons",
  "/setup/notes?view=quick",
  "/setup/forms",
  "/setup/forms/sheets/9501",
  "/setup/forms/sheets/9504",
  "/setup/forms?view=eforms",
  "/setup/forms/eforms/751",
  "/lists/providers",
  "/lists/contacts",
  "/lists/carriers",
  "/lists/referrals",
  "/lists/employees",
  "/lists/employers",
  "/lists/pharmacies",
  "/lists/places",
  "/lists/procedure-codes",
  "/setup/fees",
  "/setup/fees?view=tools",
  "/setup/fees?view=plans",
  "/setup/security?view=groups",
  "/lists/clinical?view=problems",
  "/lists/clinical?view=medications",
  "/lists/clinical?view=allergies",
  "/lists/clinics",
  "/lists/code-systems",
  "/setup/crm",
  "/setup/translation",
  "/setup/manage/automation",
  "/setup/manage/e-mail",
  "/setup/manage/e-mail?view=templates",
  "/setup/manage/e-mail?view=autographs",
  "/setup/manage/e-mail?view=master",
  "/setup/manage/inventory",
  "/setup/manage/messaging",
  "/setup/manage/messaging-buttons",
  "/setup/manage/reports",
  "/setup/manage/reports?view=misc",
  "/setup/manage/tasks",
  "/setup/manage/time-cards",
  "/setup/advanced/data-paths",
  "/setup/advanced/hie",
  "/setup/advanced/scheduled-processes",
  "/setup/advanced/show-features",
  "/setup/advanced/ssh-host-keys",
  "/setup/hl7",
  "/setup/hl7?Definition=9901",
  "/setup/hl7?view=messages",
  "/setup/this-computer",
  "/setup/this-computer?view=network",
  "/setup/cards",
  "/setup/dictation",
  "/setup/dictation?view=words",
  "/setup/dictation?view=computer",
  "/setup/devices",
  "/setup/devices?view=pins",
  "/setup/devices?view=sessions",
  "/setup/devices?view=computers",
];

export const begin = ({ today }) => {
  // The page begins with today's.
  for (const one of setup.lists.HL7Msgs) one.DateTStamp = `${today}${one.DateTStamp.slice(10)}`;
  const answer = byNumber(setup.routes, (route, { session, given, query, request }, number, key) => ({
    body: route(session.user.UserNum, given, number, request.headers["if-match"], Object.fromEntries(query)),
    etag: setup.etagOf(key, number),
  }));
  /** Setup has one job of the server. Of all others, and of all together, Workflow tells. */
  const isOfWorkflow = ({ path, query }) => {
    const [, number] = /^\/workflow\/jobs(?:\/(\d+)|$)/.exec(path) ?? [null, null];
    if (number === null) return false;
    return number ? number !== "5971" : query.get("JobType") !== "PredeterminationFollowUp";
  };
  // Workflow has settings of its own behind the same address.
  const own = ["GET /app/hl7/definitions", "GET /app/printers/queues", "POST /app/scanners/test"];
  return (asked) => {
    // The lists of tasks are those of the tasks' own made-up answers.
    if (asked.path === "/tasklists/Tree") return undefined;
    const name = `${asked.method} ${asked.path}`;
    if (own.includes(name)) return { body: setup.routes[name](0, asked.given) };
    return asked.query.get("Part") === "Workflow" || isOfWorkflow(asked) ? undefined : answer(asked);
  };
};

/** One step: presses what has these words, in the page, a panel or an open menu, and is true once it was there. */
const press = (words) => `(() => {
  const found = [...document.querySelectorAll("main button, [data-panel] button, [role=menuitem]")]
    .find((one) => one.textContent.trim().startsWith(${JSON.stringify(words)}) && one.offsetParent && !one.disabled);
  found?.click();
  return Boolean(found);
})()`;
/** Opens the row of a list that has these words. */
const pressTwice = (words) => `(() => {
  const found = [...document.querySelectorAll("[role=gridcell]")].find((one) => one.textContent.trim() === ${JSON.stringify(words)});
  found?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  return Boolean(found);
})()`;
/** The same for one of the parts that a page or a panel is cut into. */
const choose = (words) => `(() => {
  const found = [...document.querySelectorAll("[role=radio], [type=radio]")]
    .find((one) => (one.labels?.[0] ?? one).textContent.trim() === ${JSON.stringify(words)});
  found?.click();
  return Boolean(found);
})()`;
/** These words stand somewhere on the page. */
const says = (words) => `document.body.textContent.includes(${JSON.stringify(words)})`;
/** One step: gives a file to the field for one. */
const give = (field, name, text) => `(() => {
  const found = document.querySelector(${JSON.stringify(field)});
  if (!found) return false;
  const files = new DataTransfer();
  files.items.add(new File([${JSON.stringify(text)}], ${JSON.stringify(name)}));
  found.files = files.files;
  found.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
})()`;
const codes = (code) =>
  `<?xml version="1.0"?><ArrayOfProcedureCode><ProcedureCode><ProcCode>${code}</ProcCode><Descript>Made up</Descript></ProcedureCode></ArrayOfProcedureCode>`;
const form = "<ClaimForm><Description>Made up</Description><Items /></ClaimForm>";

/** What reads a file: the browser's reader of XML is under the web server's policy, and stops without these. */
/** Words into the search of Setup. */
const seek = (words) => `(() => {
  const field = document.querySelector("main input[type=search]");
  if (!field) return false;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, ${JSON.stringify(words)});
  field.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
})()`;
export const opened = [
  {
    name: "Setup: what the search finds",
    address: "/setup",
    steps: [seek("online"), says("Operatories booked online")],
  },
  {
    name: "Setup: a claim form from a file",
    address: "/setup/insurance/claim-forms",
    steps: [give("[aria-label='Claim form to import']", "form.xml", form), says("Imported.")],
  },
  {
    name: "Setup: procedure codes from a file",
    address: "/lists/procedure-codes",
    steps: [
      press("More"),
      press("Import"),
      give("[data-panel] [type=file]", "codes.xml", codes("EX990")),
      says("1 codes in the file, 1 of them new"),
    ],
  },
  {
    name: "Setup: D codes from a file",
    address: "/lists/procedure-codes",
    steps: [
      press("More"),
      press("D Codes from a file"),
      give("[data-panel] [type=file]", "codes.xml", codes("D0001")),
      says("Codes to add: 1"),
    ],
  },
  {
    name: "Setup: what a user may do",
    address: "/setup/security",
    steps: [pressTwice("bhelper"), choose("Permissions"), says("from the user groups chosen here")],
  },
];
