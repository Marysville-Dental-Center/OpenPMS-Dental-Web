// SPDX-License-Identifier: AGPL-3.0-or-later
// The screenings for the made-up web server (dev/world.mjs).
import { refuse } from "../../../../dev/world.mjs";
import { makeScreenings, lists as own } from "./screenings.mjs";
import { screeningSheet } from "./sheet.mjs";

export const lists = own;
const sheet = "/forms/0?PatNum=912&ScreenPatNum=21&ScreenGroupNum=11&BuiltIn=Screening";
export const looks = ["/public-health", "/public-health?group=11", "/public-health?group=new", sheet];
export const opened = [
  {
    name: "One screening",
    address: "/public-health?group=11",
    steps: [
      `(() => {
        const row = [...document.querySelectorAll("[role=row][aria-selected]")].find((one) => one.textContent.includes("Lower left"));
        row?.querySelector("[role=gridcell]")?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
        return Boolean(row);
      })()`,
      `document.querySelector("[data-panel] textarea")`,
    ],
  },
];

export function begin({ patients, today }) {
  const answer = makeScreenings({ today, people: patients, refuse });
  let ScreenGroupNum = 11;
  return ({ name, query, given: body }) => {
    if (name === "POST /sheets/Fill" && body?.BuiltIn === "Screening") {
      ({ ScreenGroupNum = 11 } = body);
      return { body: screeningSheet(body, today) };
    }
    // Made from what the sheet says; here only that there is one.
    if (name === "POST /screens/FromSheet")
      return answer("POST /screens", {
        query,
        body: { ScreenGroupNum, ScreenGroupOrder: 9, ScreenPatNum: null, ...body },
      });
    return answer(name, { query, body });
  };
}
