// SPDX-License-Identifier: AGPL-3.0-or-later
// A new line in the Status History of a claim, as a panel that another page opens, for example an ERA with what the payer remarked:
//
//     open(<Inside id="claim-status" ClaimNum={71} note="Contract price" onSaved={...} onClose={close} />, { name: "claim status 71" })
import { AddStatus } from "../claims/AddStatus";

declare module "../../../app/Inside" {
  interface InsideInputs {
    /** `onSaved` gets the error code that was chosen, 0 without one. */
    "claim-status": {
      ClaimNum: number;
      note?: string;
      onSaved?: (TrackingErrorDefNum: number) => void;
      onClose: () => void;
    };
  }
}

export default AddStatus;
