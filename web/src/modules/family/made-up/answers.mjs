// SPDX-License-Identifier: AGPL-3.0-or-later
// Family for the made-up web server (dev/world.mjs).
import { patterns, refuse } from "../../../../dev/world.mjs";
import { editLists } from "./edit.mjs";
import { familyAnswers, lists as rows } from "./family.mjs";

/** They change with what is saved. */
export const lists = () => {
  const all = { ...rows };
  for (const [name, more] of Object.entries(editLists)) all[name] = [...(rows[name] ?? []), ...more];
  return all;
};
export const rights = [
  "FamilyModule",
  "PatientEdit",
  "SuperFamilyDisband",
  "PatientSSNView",
  "PatientDOBView",
  "PatientBillingEdit",
  "PatPriProvEdit",
  "PatientApptRestrict",
  "RefAttachAdd",
  "RefAttachDelete",
  "InsPlanChangeAssign",
  "InsPlanChangeSubsc",
  "InsPlanEdit",
  "InsPlanOrthoEdit",
  "InsPlanPickListExisting",
  "InsuranceVerification",
  "CarrierCreate",
  "CarrierEdit",
];
export const looks = [
  "/patients/912/family",
  "/patients/912/edit",
  "/patients/913/family",
  "/patients/440/family",
  "/patients/add-family",
  "/patients/912/insurance",
  "/patients/440/insurance",
  "/patients/533/insurance",
  "/patients/912/eligibility",
  "/insurance/plans/1?patplan=1",
  "/insurance/plans/new?patient=912&subscriber=913&relation=Spouse&order=1",
];

// ---- What opens on them ----

const withText = (selector, words) =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})].find((one) => one.textContent.trim() === ${JSON.stringify(words)} && one.offsetParent)`;
/** Presses it once, as soon as it is there. */
const press = (words, selector = "button") => `(() => {
  const found = ${withText(selector, words)};
  found?.click();
  return Boolean(found);
})()`;
const entry = (words) => `(() => {
  const found = [...document.querySelectorAll("[role=menuitem]")].find((one) => one.textContent.trim().startsWith(${JSON.stringify(words)}));
  found?.click();
  return Boolean(found);
})()`;
/** The row of a list with these words. */
const openRow = (words) => `(() => {
  const found = [...document.querySelectorAll("[role=treegrid] [role=gridcell], [role=grid] [role=gridcell]")].find((one) => one.textContent.trim() === ${JSON.stringify(words)});
  found?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  return Boolean(found);
})()`;
const isPanel = (title) => `document.querySelector("[data-panel] h2")?.textContent.trim() === ${JSON.stringify(title)}`;
const plan = "/insurance/plans/1?patplan=1";

export const opened = [
  ...["Benefits", "Fee schedules", "Other Ins Info", "Ortho", "Subst Codes", "Audit Trail"].map((section) => ({
    name: `The insurance plan, ${section}`,
    address: plan,
    steps: [
      press(section),
      `document.querySelector("nav [aria-current=true]")?.textContent === ${JSON.stringify(section)}`,
    ],
  })),
  {
    name: "The insurance plan, a benefit",
    address: plan,
    steps: [
      press("Benefits"),
      `(() => { const all = [...document.querySelectorAll("main input[type=radio]")].find((one) => one.closest("label")?.textContent.trim() === "All rows"); all?.click(); return Boolean(all); })()`,
      openRow("CoInsurance"),
      isPanel("Edit benefit"),
    ],
  },
  {
    name: "The insurance plan, Pick From List",
    address: plan,
    steps: [press("Pick From List"), `document.querySelector("[aria-label='Insurance Plans'] [role=gridcell]")`],
  },
  {
    name: "The insurance plan, its coverage",
    address: plan,
    steps: [press("Edit"), `document.querySelector("main input[maxlength='40']")`],
  },
  {
    name: "Add insurance",
    address: "/patients/912/insurance",
    steps: [
      press("Add insurance"),
      isPanel("Add insurance"),
      `document.querySelectorAll("[data-panel] input[type=radio]").length > 2`,
    ],
  },
  {
    name: "Insurance remaining",
    address: "/patients/912/insurance",
    steps: [press("Insurance remaining"), isPanel("Insurance remaining")],
  },
  {
    name: "Insurance history",
    address: "/patients/912/insurance",
    steps: [press("Edit history"), isPanel("Insurance history"), `document.querySelector("[data-panel] input")`],
  },
  {
    name: "Pending insurance",
    address: "/patients/533/insurance",
    steps: [press("Review"), isPanel("Pending insurance"), `document.querySelector("[data-panel] input[type=radio]")`],
  },
  {
    name: "Discount plan",
    address: "/patients/440/insurance",
    steps: [press("Edit"), isPanel("Discount plan"), `document.querySelector("[data-panel] textarea")`],
  },
  {
    name: "Insurance, Plans for Family",
    address: "/patients/912/insurance",
    steps: [
      press("More for insurance"),
      entry("Plans for Family"),
      `document.querySelector("[data-panel] [role=gridcell]")`,
    ],
  },
  {
    name: "Family, Move",
    address: "/patients/913/family",
    steps: [
      `(() => { const more = [...document.querySelectorAll("main button")].filter((one) => /^More for/.test(one.textContent.trim()))[2]; more?.click(); return Boolean(more); })()`,
      entry("Move to another family"),
      `document.querySelector("[data-panel]")`,
    ],
  },
  ...["Recall", "Referrals"].map((card, at) => ({
    name: `Family, ${card}`,
    address: "/patients/912/family",
    steps: [
      `(() => {
        const open = [...document.querySelectorAll("main button")].filter((one) => one.textContent.trim() === "Open")[${at}];
        open?.click();
        return Boolean(open);
      })()`,
      // All of its rows stand in view.
      `(() => { const list = document.querySelector("[data-panel] [role=grid], [data-panel] [role=treegrid]"); return list && list.querySelector("[role=gridcell]") && list.scrollHeight <= list.clientHeight + 2; })()`,
      // The one that is open, below the list.
      `document.querySelectorAll("[data-panel] input").length > 3`,
    ],
  })),
  {
    name: "Family, Add a clone",
    address: "/patients/912/family",
    steps: [
      `(() => {
        const card = [...document.querySelectorAll("main section")].find((one) => one.querySelector("h2")?.textContent.trim() === "Patient clones");
        const add = [...(card?.querySelectorAll("button") ?? [])].find((one) => one.textContent.trim() === "Add");
        add?.click();
        return Boolean(add);
      })()`,
      `document.querySelector("[data-panel] select, [data-panel] [role=combobox]")`,
    ],
  },
];

export const begin = ({ patients }) => patterns(familyAnswers(patients, refuse));
