// SPDX-License-Identifier: AGPL-3.0-or-later
// For the bell in the header: what the panel "messages" has in it.
import { Messaging } from "../messages/Messaging";

declare module "../../../app/Inside" {
  interface InsideInputs {
    "office-messaging": Record<never, never>;
  }
}

export default Messaging;
