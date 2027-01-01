// SPDX-License-Identifier: AGPL-3.0-or-later
declare module "../../../app/panels" {
  interface PanelInputs {
    /** The page of the prescribing service for a patient, or that of the refill requests and transaction errors. */
    erx: { PatNum: number; Page?: "RefillsErrors" };
  }
}

export { ErxPanel as default } from "../ErxPanel";
