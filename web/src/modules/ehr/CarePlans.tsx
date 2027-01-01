// SPDX-License-Identifier: AGPL-3.0-or-later
// Care plans: a goal, which is a concept of SNOMED CT, and what the patient is to do. Without that code system there is no goal to choose, and
// that is said before anybody begins.
import { useState } from "react";
import { useApi } from "../../app/data";
import { useSidePanel } from "../../app/panel";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { DateField } from "../../ui/DateField";
import { shortDate, useToday } from "../../ui/dates";
import { Fields, NoteField } from "../../ui/Field";
import type { CarePlan } from "./ehr";
import { FindCode, useHasSnomed, useSnomedNames } from "./fields";
import { PartCard } from "./PartCard";
import { NotYet, RecordPanel } from "./RecordPanel";

const none: readonly CarePlan[] = [];
const noSnomed = "SNOMED CT isn't imported, so there is no goal to choose from.";

export function CarePlans({ PatNum }: { PatNum: number }) {
  const { open, close } = useSidePanel();
  const hasSnomed = useHasSnomed();
  const answer = useApi(
    "listEhrCarePlans",
    { Query: { PatNum, Limit: 1000 } },
    { old: { types: ["ehrcareplan.*"], PatNum } },
  );
  const rows = (answer.data?.data.Items ?? none).toSorted((one, other) =>
    (other.DatePlanned ?? "").localeCompare(one.DatePlanned ?? ""),
  );
  const nameOf = useSnomedNames(rows.map((one) => one.SnomedEducation));
  const openOne = (EhrCarePlanNum: number | null) =>
    void open(
      <CarePlanPanel
        PatNum={PatNum}
        EhrCarePlanNum={EhrCarePlanNum}
        onChanged={() => void answer.refetch({ cancelRefetch: false })}
        onClose={close}
      />,
      { name: `care plan ${EhrCarePlanNum ?? "new"}` },
    );
  return (
    <PartCard
      title="Care Plans"
      answer={answer}
      about={
        hasSnomed === false && (
          <Bar kind="info">
            {`${noSnomed} It is imported in Setup > Chart > EHR > Code System Importer of the Windows app.`}
          </Bar>
        )
      }
      rows={rows}
      keyOf={(one) => one.EhrCarePlanNum ?? 0}
      nameOf={(one) => nameOf(one.SnomedEducation) || "care plan"}
      onOpen={(one) => openOne(one.EhrCarePlanNum ?? 0)}
      add={{ ...(hasSnomed === false && { why: noSnomed }), onPress: () => openOne(null) }}
      empty="No care plans are entered yet."
      columns={[
        { head: "Date", show: (one) => shortDate(one.DatePlanned) || "No date" },
        { head: "Goal", show: (one) => nameOf(one.SnomedEducation) },
        { head: "Instructions", show: (one) => one.Instructions },
      ]}
    />
  );
}

function CarePlanPanel({
  PatNum,
  EhrCarePlanNum,
  onChanged,
  onClose,
}: {
  PatNum: number;
  EhrCarePlanNum: number | null;
  onChanged: () => void;
  onClose: () => void;
}) {
  const title = "Care Plan Edit";
  const today = useToday();
  const isNew = EhrCarePlanNum === null;
  const Path = { EhrCarePlanNum: EhrCarePlanNum ?? 0 };
  const answer = useApi("getEhrCarePlan", { Path }, { isOn: !isNew, old: { types: ["ehrcareplan.*"], PatNum } });
  const create = useSave("createEhrCarePlan");
  const update = useSave("updateEhrCarePlan");
  const remove = useSave("deleteEhrCarePlan");
  const [found, setFound] = useState<{ code: string; text: string } | null>(null);
  const one = answer.data?.data;
  const nameOf = useSnomedNames([one?.SnomedEducation]);
  if (!isNew && !one)
    return <NotYet title={title} error={answer.error} onRetry={() => void answer.refetch()} onClose={onClose} />;
  return (
    <RecordPanel
      title={title}
      isNew={isNew}
      answer={answer}
      fieldsOf={(one) => ({
        DatePlanned: one ? (one.DatePlanned ?? null) : today,
        SnomedEducation: one?.SnomedEducation ?? "",
        Instructions: one?.Instructions ?? "",
      })}
      check={(mine) => ({
        DatePlanned: mine.DatePlanned ? null : "Date invalid",
        SnomedEducation: mine.SnomedEducation ? null : "Missing SNOMED CT goal",
      })}
      send={(mine, changes, etag) =>
        isNew ? create.save({ Body: { PatNum, ...mine } }) : update.save({ Path, Body: changes }, { etag })
      }
      remove={{ text: "The care plan is deleted.", send: (etag) => remove.save({ Path }, { etag }) }}
      onChanged={onChanged}
      onClose={onClose}
    >
      {({ mine, faults, set, take }, readOnly) => (
        <Fields>
          <DateField
            label="Date"
            value={mine.DatePlanned}
            readOnly={readOnly}
            fault={faults.DatePlanned}
            onChange={take("DatePlanned")}
          />
          <FindCode
            label="SNOMED CT Goal"
            system="SNOMEDCT"
            value={mine.SnomedEducation}
            fault={faults.SnomedEducation}
            text={found?.code === mine.SnomedEducation ? found.text : nameOf(mine.SnomedEducation)}
            readOnly={readOnly}
            onFind={(code, text) => {
              setFound({ code, text });
              set({ SnomedEducation: code });
            }}
          />
          <NoteField
            label="Instructions"
            value={mine.Instructions}
            readOnly={readOnly}
            onChange={(Instructions) => set({ Instructions })}
          />
        </Fields>
      )}
    </RecordPanel>
  );
}
