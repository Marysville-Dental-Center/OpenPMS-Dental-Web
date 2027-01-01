// SPDX-License-Identifier: AGPL-3.0-or-later
// The EOBs of a preauthorization, as a panel that its claim opens:
//
//     open(<Inside id="preauth-eobs" ClaimNumPreAuth={71} onChanged={...} />, { name: "EOB of claim 71" })
import { Eobs } from "../payments/Eobs";

declare module "../../../app/Inside" {
  interface InsideInputs {
    /** `onChanged`: one was added or deleted. */
    "preauth-eobs": { ClaimNumPreAuth: number; onChanged: () => void };
  }
}

export default Eobs;
