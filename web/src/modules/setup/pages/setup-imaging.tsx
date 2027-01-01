// SPDX-License-Identifier: AGPL-3.0-or-later
// The pages of Setup > Imaging, by the word in the address. What belongs to one computer stands in This computer.
import type { ComponentType } from "react";
import type { PageProps } from "../../../app/built";
import { Where } from "../../../app/NotBuilt";
import { Devices } from "../imaging/Devices";
import { Mounts } from "../imaging/Mounts";
import { SetupFrame } from "../SetupFrame";

const pages: Readonly<Record<string, ComponentType>> = { devices: Devices, mounts: Mounts };

export default function SetupImaging({ page = "mounts" }: PageProps) {
  const Page = Object.hasOwn(pages, page) ? pages[page] : undefined;
  return <SetupFrame>{Page ? <Page key={page} /> : <Where id="setup-imaging" isPart />}</SetupFrame>;
}
