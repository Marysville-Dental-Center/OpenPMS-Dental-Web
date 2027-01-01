// SPDX-License-Identifier: AGPL-3.0-or-later
import { Pharmacies } from "../lists/Pharmacies";
import { SetupFrame } from "../SetupFrame";

export default function PharmaciesPage() {
  return (
    <SetupFrame>
      <Pharmacies />
    </SetupFrame>
  );
}
