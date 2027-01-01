// SPDX-License-Identifier: AGPL-3.0-or-later
// What a patient's medical history is made of: each list by the word in the address. docs/pages/list-clinical.md.
import { useAddress } from "../../../app/address";
import { Allergies } from "../clinical/Allergies";
import { Medications } from "../clinical/Medications";
import { Problems } from "../clinical/Problems";
import { SetupFrame } from "../SetupFrame";

const views = { problems: Problems, medications: Medications, allergies: Allergies } as const;

export default function ListClinicalPage() {
  const [{ view }] = useAddress();
  const now = Object.hasOwn(views, view ?? "") ? (view as keyof typeof views) : "problems";
  const One = views[now];
  return (
    <SetupFrame>
      <One key={now} />
    </SetupFrame>
  );
}
