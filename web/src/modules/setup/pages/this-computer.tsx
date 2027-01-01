// SPDX-License-Identifier: AGPL-3.0-or-later
// This computer, and the scanners and printers in the network. docs/pages/this-computer.md.
import { useAddress } from "../../../app/address";
import { NetworkDevices } from "../network/NetworkDevices";
import { SetupFrame } from "../SetupFrame";
import { ThisComputer } from "../this-computer/ThisComputer";

export default function ThisComputerPage() {
  const [{ view }] = useAddress();
  return <SetupFrame>{view === "network" ? <NetworkDevices /> : <ThisComputer />}</SetupFrame>;
}
