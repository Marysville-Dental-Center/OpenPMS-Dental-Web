// SPDX-License-Identifier: AGPL-3.0-or-later
// Sheets. The eForms, letters and the questionnaire, which will stand beside them, say where they are.
import { useAddress } from "../../../app/address";
import { later } from "../../../app/later";
import { Card } from "../../../ui/Card";
import { SetupFrame } from "../SetupFrame";
import { Layouts } from "../sheets/Layouts";

const others: Readonly<Record<string, string>> = {
  eforms: "eForms",
  letters: "Letters",
  questionnaire: "Questionnaire",
};

export default function FormsSetupPage() {
  const [{ view }] = useAddress();
  const other = Object.hasOwn(others, view ?? "") ? others[view ?? ""] : undefined;
  return (
    <SetupFrame>
      {other ? (
        <Card title={other} icon="tasks">
          <p>{later}</p>
          <p>{`Setup > Forms and Notes > ${other}`}</p>
        </Card>
      ) : (
        <Layouts />
      )}
    </SetupFrame>
  );
}
