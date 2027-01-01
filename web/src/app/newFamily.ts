// SPDX-License-Identifier: AGPL-3.0-or-later
// From Select Patient to Add family with what was typed there. Only in memory: a name is never in an address, nor in the browser's history.
import type { RouterHistory } from "@tanstack/react-router";
import type { NewPatient } from "./patient-search";

export const addFamily = "/patients/add-family";

let begun: NewPatient | null = null;

/** Goes to Add family. Whoever stays, as something there isn't saved, and then goes elsewhere has given it up: nothing of it is kept. */
export function beginFamily(history: RouterHistory, given: NewPatient): void {
  begun = given;
  const stop = history.subscribe(({ location }) => {
    if (begun === given && location.pathname === addFamily) return;
    if (begun === given) begun = null;
    stop();
  });
  history.push(addFamily);
}

/** What the form of the family begins with. Once it has that it says `familyTaken`, and any other one begins empty. */
export const familyBegun = (): NewPatient => begun ?? {};
export const familyTaken = (): void => {
  begun = null;
};
