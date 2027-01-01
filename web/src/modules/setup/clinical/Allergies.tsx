// SPDX-License-Identifier: AGPL-3.0-or-later
// Allergies that a patient can have (FormAllergySetup.cs, FormAllergyDefEdit.cs).
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { CheckField } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";
import { Rows } from "../lists/Rows";
import { inOrder } from "../lists/rules";
import { changed, type Table, useTable } from "../table";
import { type Allergy, type AllergyDraft, allergyFault, allergyTypes } from "./clinical";

const table: Table<"AllergyDefNum"> = {
  lists: [],
  key: "AllergyDefNum",
  get: "getAllergyDef",
  create: "createAllergyDef",
  update: "updateAllergyDef",
  remove: "deleteAllergyDef",
};
const draftOf = (row: Allergy | undefined): AllergyDraft => ({
  Description: row?.Description ?? "",
  SnomedType: row?.SnomedType ?? "None",
  MedicationNum: row?.MedicationNum ?? null,
  UniiCode: row?.UniiCode ?? "",
  IsHidden: row?.IsHidden ?? false,
});

export function Allergies() {
  const { lists, error, refetch } = useLists("Medications");
  const answer = useApi("listAllergyDefs", { Query: { Limit: 1000 } }, { old: { types: ["allergydef.*"] } });
  const { missing } = useRights();
  const { save, remove, isSaving } = useTable<"AllergyDefNum", Allergy>(table);
  const tell = useTell();
  const { history } = useRouter();
  const [withHidden, setHidden] = useState(false);
  const allowed = missing("AllergyDefEdit");
  const readOnly = Boolean(allowed.needs || allowed.why);
  const all = (answer.data?.data.Items ?? []) as readonly Allergy[];
  const nameOfMedication = (key: number | null) =>
    lists?.Medications.find(({ MedicationNum }) => MedicationNum === key)?.MedName ?? "";
  const again = (fault: string | null) => {
    void answer.refetch();
    return fault;
  };
  return (
    <Rows<Allergy, AllergyDraft>
      title="Allergies"
      one="allergy"
      rows={
        lists && answer.data
          ? inOrder(
              all.filter(({ IsHidden }) => withHidden || !IsHidden),
              (row) => [row.Description],
            )
          : undefined
      }
      error={error ?? answer.error}
      onRetry={() => {
        refetch();
        void answer.refetch();
      }}
      allowed={allowed}
      rowKey={(row) => row.AllergyDefNum}
      nameOf={(row) => row.Description}
      wordsOf={(row) => [row.Description]}
      isQuiet={(row) => row.IsHidden}
      menuOf={(row) => [
        {
          text: "Merge into another one...",
          ...missing("AllergyMerge"),
          onSelect: () => history.push(`/tools/merge/allergies?from=${row.AllergyDefNum}`),
        },
      ]}
      columns={[
        { id: "name", head: "Description", kind: "show", show: (row) => row.Description },
        {
          id: "type",
          head: "Allergy Type",
          kind: "show",
          isExtra: true,
          show: (row) => row.SnomedType !== "None" && allergyTypes.find(({ value }) => value === row.SnomedType)?.text,
        },
        {
          id: "code",
          head: "Medication or UNII",
          kind: "show",
          isExtra: true,
          show: (row) => nameOfMedication(row.MedicationNum) || row.UniiCode,
        },
        {
          id: "hidden",
          head: "Hidden",
          width: "5rem",
          kind: "switch",
          isOn: (row) => row.IsHidden,
          why: () => (readOnly ? "You may look at it only." : undefined),
          onChange: (row, IsHidden) =>
            void save(row, { IsHidden })
              .then(again)
              .then((text) => text && tell({ kind: "danger", text })),
        },
      ]}
      sieve={<CheckField label="Show Hidden" checked={withHidden} onChange={setHidden} />}
      form={{
        first: draftOf,
        fields: (row) => () => [
          { kind: "text", name: "Description", label: "Description", required: true },
          { kind: "choice", name: "SnomedType", label: "Allergy Type", choices: allergyTypes, isWide: true },
          {
            kind: "own",
            label: "Medication",
            show: (draft, set) => (
              <PickField
                label="Medication"
                hint="The allergy is to this one."
                readOnly={readOnly}
                canBeNone
                none="None"
                value={draft.MedicationNum}
                // A hidden one isn't offered, but stays where it is.
                choices={(lists?.Medications ?? [])
                  .filter((one) => !one.IsHidden || one.MedicationNum === row?.MedicationNum)
                  .toSorted((one, other) => one.MedName.localeCompare(other.MedName, "en-US"))
                  .map((one) => ({ value: one.MedicationNum, text: one.MedName }))}
                onChange={(MedicationNum) => set({ MedicationNum })}
              />
            ),
          },
          {
            kind: "text",
            name: "UniiCode",
            label: "UNII code",
            hint: "10 letters and digits, where there is no medication.",
            maxLength: 255,
          },
          { kind: "switch", name: "IsHidden", label: "Hidden" },
        ],
        faultOf: allergyFault,
        save: async (row, draft) => again(await save(row, row ? changed(draft, draftOf(row)) : draft)),
        isSaving,
      }}
      remove={async (row) => again(await remove(row))}
      removeText="Not while a patient has it or a prescription alert names it. Then it can be hidden instead."
    >
      {answer.data?.data.Next && <p>There are more than 1000. Only the first ones are here.</p>}
    </Rows>
  );
}
