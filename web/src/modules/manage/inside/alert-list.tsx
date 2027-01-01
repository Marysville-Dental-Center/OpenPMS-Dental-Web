// SPDX-License-Identifier: AGPL-3.0-or-later
// For the bell in the header: the newest alerts, without a title. `onLeave` is called before one leads to another page.
import { AlertList } from "../alerts/AlertList";

declare module "../../../app/Inside" {
  interface InsideInputs {
    "alert-list": { onLeave: () => void };
  }
}

export default AlertList;
