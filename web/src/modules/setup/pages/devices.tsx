// SPDX-License-Identifier: AGPL-3.0-or-later
// Front Desk Devices, with the computers. docs/pages/devices.md.
import { Devices } from "../devices/Devices";
import { SetupFrame } from "../SetupFrame";

export default function DevicesPage() {
  return (
    <SetupFrame>
      <Devices />
    </SetupFrame>
  );
}
