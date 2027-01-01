// SPDX-License-Identifier: AGPL-3.0-or-later
declare module "../../../app/panels" {
  interface PanelInputs {
    /** New Rx for the patient, or with `RxNum` one that is there. */
    prescriptions: { PatNum: number; RxNum?: number };
  }
}

export { RxPanel as default } from "../RxPanel";
