// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's own fields, changed where they stand.
import type { Schemas } from "../../api/types";
import { PatientFields as Fields } from "../../app/fields/PatientFields";
import { Card } from "../../ui/Card";
import type { OnScreen } from "./data";
import type { Lists } from "./lists";
import type { InfoRow } from "./patient-rows";
import { Value } from "./Value";

export function PatientFields({
  rows,
  answer,
  lists,
  onScreen,
}: {
  rows: readonly InfoRow[];
  answer: Schemas["FamilyModule"];
  lists: Lists;
  onScreen: OnScreen;
}) {
  return (
    <Card title="Patient fields" icon="tasks">
      <Fields
        PatNum={answer.PatNum}
        stored={answer.PatFields ?? []}
        items={lists.all("PatFieldPickItems")}
        etagOf={(number) => answer.ETags.find((one) => one.Resource === "patfields" && one.Key === number)?.ETag}
        screens={[onScreen.screen]}
        onOld={onScreen.reread}
        rows={rows.map(({ key, label, value, look }) => ({
          key,
          name: label,
          def: key.startsWith("field ")
            ? lists.find("PatFieldDefs", "PatFieldDefNum", Number(key.slice(6)))
            : undefined,
          shown: value,
          look: <Value value={value} look={look} />,
        }))}
      />
    </Card>
  );
}
