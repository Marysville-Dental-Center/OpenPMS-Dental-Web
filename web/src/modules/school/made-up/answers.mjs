// SPDX-License-Identifier: AGPL-3.0-or-later
// The dental school for the made-up web server (dev/world.mjs).
import { refuse } from "../../../../dev/world.mjs";
import { makeSchool, lists as own } from "./school.mjs";

const first = makeSchool({ today: "2027-01-12", refuse });
export const lists = { ...own, ...first.lists() };
export const looks = [
  "/school",
  "/school?student=9011",
  ...["evaluations", "dispensary", "students", "classes", "needed", "forms", "scales", "groups"].map(
    (part) => `/school?part=${part}`,
  ),
];
const openRow = (words) => `(() => {
  const row = [...document.querySelectorAll("[role=row][aria-selected]")].find((one) => one.textContent.includes("${words}"));
  row?.querySelector("[role=gridcell]")?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  return Boolean(row);
})()`;
const isOpen = `document.querySelector("[data-panel] input")`;
export const opened = [
  { name: "One evaluation", address: "/school?part=evaluations", steps: [openRow("Crown preparation"), isOpen] },
  { name: "One evaluation definition", address: "/school?part=forms", steps: [openRow("Crown preparation"), isOpen] },
  { name: "One grading scale", address: "/school?part=scales", steps: [openRow("Points"), isOpen] },
];

export function begin({ today }) {
  const school = makeSchool({ today, refuse });
  return ({ name, query, given: body }) => school.answer(name, { query, body });
}
