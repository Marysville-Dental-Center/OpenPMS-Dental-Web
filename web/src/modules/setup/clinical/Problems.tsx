// SPDX-License-Identifier: AGPL-3.0-or-later
// Problems that a patient can have (FormDiseaseDefs.cs, FormDiseaseDefEdit.cs), in the practice's order.
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { ask as read } from "../../../api/client";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField } from "../../../ui/Field";
import { faultText, useListsAgain } from "../asking";
import { Rows } from "../lists/Rows";
import { orderIn } from "../order";
import { changed, type Table, useTable } from "../table";
import { CodeField } from "./CodeField";
import { byName, inList, inThisOrder, type Problem, type ProblemDraft, problemFault } from "./clinical";

const table: Table<"DiseaseDefNum"> = {
  lists: ["DiseaseDefs"],
  key: "DiseaseDefNum",
  get: "getDiseaseDef",
  create: "createDiseaseDef",
  update: "updateDiseaseDef",
  remove: "deleteDiseaseDef",
};
const draftOf = (row: Problem | undefined): ProblemDraft => ({
  DiseaseName: row?.DiseaseName ?? "",
  ICD9Code: row?.ICD9Code ?? "",
  Icd10Code: row?.Icd10Code ?? "",
  SnomedCode: row?.SnomedCode ?? "",
  IsHidden: row?.IsHidden ?? false,
});

export function Problems() {
  const { lists, error, refetch } = useLists("DiseaseDefs");
  const { missing } = useRights();
  const { save, remove, isSaving } = useTable<"DiseaseDefNum", Problem>(table);
  const replace = useSave("replaceDiseaseDefs");
  const fill = useSave("fillDiseaseDefSnomedCodes");
  const again = useListsAgain();
  const ask = useAsk();
  const tell = useTell();
  const { history } = useRouter();
  const [withHidden, setHidden] = useState(false);
  const allowed = missing("ProblemDefEdit");
  const all = (lists?.DiseaseDefs ?? []).toSorted(
    (one, other) => one.ItemOrder - other.ItemOrder || one.DiseaseDefNum - other.DiseaseDefNum,
  );
  const say = (fault: string | null) => fault && tell({ kind: "danger", text: fault });

  /** The list is saved whole, as it is at this moment: only the places of its rows are others. */
  const order = async (keys: readonly number[]) => {
    try {
      const { data, etag } = await read("getAllDiseaseDefs", {});
      const Items = inThisOrder(data.Items, keys).map(inList);
      const saved = await replace.save({ Body: { Items } }, { etag });
      if (!saved.ok) say(faultText(saved.error));
    } catch (error) {
      say(faultText(error));
    }
    again("DiseaseDefs");
  };
  const alphabetize = async () => {
    const isSure = await ask({
      title: "Order the problems alphabetically?",
      text: "They will be ordered by their description. This cannot be undone.",
      yes: "Alphabetize",
      isCareful: true,
    });
    if (isSure) await order(byName(all).map(({ DiseaseDefNum }) => DiseaseDefNum));
  };
  /** Map to ICD9 of the window SNOMED CT (FormSnomeds). */
  const fillCodes = async () => {
    const isSure = await ask({
      title: "Map to ICD-9?",
      text: "This adds the SNOMED CT code to each problem that has an ICD-9 code and none of SNOMED CT, if the ICD-9 code correlates to exactly one. Where there is any ambiguity none is added.",
      yes: "Add Codes",
      isCareful: true,
    });
    if (!isSure) return;
    const saved = await fill.save({});
    if (!saved.ok) say(faultText(saved.error));
    else tell({ kind: "done", text: `SNOMED CT codes added: ${saved.data.Count}` });
    again("DiseaseDefs");
  };
  return (
    <Rows<Problem, ProblemDraft>
      title="Problems"
      one="problem"
      rows={lists && all.filter(({ IsHidden }) => withHidden || !IsHidden)}
      error={error}
      onRetry={refetch}
      allowed={allowed}
      rowKey={(row) => row.DiseaseDefNum}
      nameOf={(row) => row.DiseaseName}
      wordsOf={(row) => [row.DiseaseName, row.ICD9Code, row.Icd10Code, row.SnomedCode]}
      isQuiet={(row) => row.IsHidden}
      menuOf={(row) => [
        {
          text: "Merge into another one...",
          ...allowed,
          onSelect: () => history.push(`/tools/merge/problems?from=${row.DiseaseDefNum}`),
        },
      ]}
      onOrder={(keys) =>
        void order(
          orderIn(
            all.map(({ DiseaseDefNum }) => DiseaseDefNum),
            keys,
          ),
        )
      }
      columns={[
        { id: "name", head: "Description", kind: "show", show: (row) => row.DiseaseName },
        { id: "icd9", head: "ICD-9", width: "6rem", kind: "show", isExtra: true, show: (row) => row.ICD9Code },
        { id: "icd10", head: "ICD-10", width: "6rem", kind: "show", show: (row) => row.Icd10Code },
        { id: "snomed", head: "SNOMED CT", width: "8rem", kind: "show", isExtra: true, show: (row) => row.SnomedCode },
        {
          id: "hidden",
          head: "Hidden",
          width: "5rem",
          kind: "switch",
          isOn: (row) => row.IsHidden,
          why: () => (allowed.needs || allowed.why ? "You may look at it only." : undefined),
          onChange: (row, IsHidden) => void save(row, { IsHidden }).then(say),
        },
      ]}
      sieve={<CheckField label="Show Hidden" checked={withHidden} onChange={setHidden} />}
      actions={
        <>
          <Button {...allowed} busy={replace.isSaving} onPress={() => void alphabetize()}>
            Alphabetize
          </Button>
          <Button {...allowed} busy={fill.isSaving} onPress={() => void fillCodes()}>
            Map to ICD-9
          </Button>
        </>
      }
      form={{
        first: draftOf,
        fields: () => () => [
          { kind: "text", name: "DiseaseName", label: "Description", required: true },
          ...(
            [
              ["ICD9Code", "ICD-9 Code", "icd9"],
              ["Icd10Code", "ICD-10 Code", "icd10"],
              ["SnomedCode", "SNOMED CT Code", "snomed"],
            ] as const
          ).map(([name, label, system]) => ({
            kind: "own" as const,
            label,
            show: (draft: ProblemDraft, set: (change: Partial<ProblemDraft>) => void) => (
              <CodeField
                label={label}
                system={system}
                value={draft[name]}
                readOnly={Boolean(allowed.needs || allowed.why)}
                onChange={(code) => set({ [name]: code })}
              />
            ),
          })),
          { kind: "switch", name: "IsHidden", label: "Hidden" },
        ],
        faultOf: (draft, row) => problemFault(draft, row, all),
        // Names may repeat, as in the Windows app.
        save: (row, draft) => save(row, row ? changed(draft, draftOf(row)) : { ...draft, AllowSameName: true }),
        isSaving,
      }}
      remove={remove}
      removeText="Not while a patient has it or something else uses it. Then it can be hidden instead."
    />
  );
}
