// SPDX-License-Identifier: AGPL-3.0-or-later
// Sheets and eForms. The letters and the questionnaire, which will stand beside them, say where they are.
import { useAddress } from "../../../app/address";
import { later } from "../../../app/later";
import { Card } from "../../../ui/Card";
import { EForms } from "../eforms/FormList";
import { SettingsPage } from "../preferences/SettingsPage";
import { SetupFrame } from "../SetupFrame";
import { Dashboards } from "../sheets/Dashboards";
import { Layouts } from "../sheets/Layouts";
import { patientFormsPage } from "../sheets/pages";

const others: Readonly<Record<string, string>> = {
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
      ) : view === "eforms" ? (
        <EForms />
      ) : view === "dashboards" ? (
        <Dashboards />
      ) : view === "options" ? (
        <SettingsPage page={patientFormsPage} where="Setup > Forms and Notes" />
      ) : (
        <Layouts />
      )}
    </SetupFrame>
  );
}
