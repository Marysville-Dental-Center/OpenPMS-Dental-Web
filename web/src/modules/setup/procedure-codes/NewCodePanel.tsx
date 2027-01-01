// SPDX-License-Identifier: AGPL-3.0-or-later
// New Code (FormProcCodeNew.cs): a kind fills in the rest, and one can add several, one after the other.
import { useRef, useState } from "react";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { CheckField, ChoiceField, Fields, TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { faultText, useListsAgain } from "../asking";
import { kinds, type NewCode, newFault, newOf, paintTypes, treatAreas } from "./code";
import type { Code, Def } from "./list";
import styles from "./ProcedureCodes.module.css";

export function NewCodePanel({
  codes,
  categories,
  isMedical,
  onClose,
}: {
  codes: readonly Code[];
  categories: readonly Def[];
  isMedical: boolean;
  onClose: () => void;
}) {
  const [kind, setKind] = useState(0);
  const [draft, setDraft] = useState(() => newOf(0, categories));
  const [added, setAdded] = useState<readonly string[]>([]);
  const [fault, setFault] = useState<string | null>(null);
  const { save, isSaving } = useSave("createProcedureCode");
  const again = useListsAgain();
  const tell = useTell();
  const form = useRef<HTMLDivElement>(null);
  const isUnsaved = JSON.stringify(draft) !== JSON.stringify(newOf(kind, categories));
  useUnsaved(isUnsaved);
  const set = (change: Partial<NewCode>) => {
    setDraft({ ...draft, ...change });
    setFault(null);
  };
  const add = async (): Promise<boolean> => {
    const wrong = added.includes(draft.ProcCode) ? "That code already exists." : newFault(draft, codes);
    setFault(wrong);
    if (wrong) return false;
    const saved = await save({ Body: draft });
    if (!saved.ok) {
      setFault(faultText(saved.error));
      return false;
    }
    again("ProcedureCodes");
    tell({ kind: "done", text: `${draft.ProcCode} is added.` });
    return true;
  };
  const addAnother = async () => {
    if (!(await add())) return;
    setAdded([...added, draft.ProcCode]);
    // All but the code stays, as one often adds several of a kind.
    setDraft({ ...draft, ProcCode: kind ? "D" : "" });
    form.current?.querySelector<HTMLInputElement>("[data-first] input")?.focus();
  };
  const choices = <T extends string>(names: readonly T[]) => names.map((value) => ({ value, text: value }));
  const last = added.at(-1);
  return (
    <Panel
      title="New Code"
      message={fault && <Bar kind="danger">{fault}</Bar>}
      onSave={async () => {
        const isAdded = await add();
        if (isAdded) onClose();
        return isAdded;
      }}
      isSaving={isSaving}
      isUnsaved={isUnsaved}
      onClose={onClose}
      buttons={
        <Button busy={isSaving} onPress={() => void addAnother()}>
          Save and add another
        </Button>
      }
    >
      <div ref={form} className={styles.stack}>
        {!isMedical && (
          <ChoiceField
            label="Type"
            hint="Fills in what is usual for it"
            value={kind}
            choices={kinds.map(([text], value) => ({ value, text }))}
            onChange={(next) => {
              setKind(next);
              setDraft(newOf(next, categories));
              setFault(null);
            }}
          />
        )}
        <Fields>
          <div data-first>
            <TextField
              label="Code"
              required
              maxLength={15}
              value={draft.ProcCode}
              hint={last && `Code previous: ${last}`}
              onChange={(ProcCode) => set({ ProcCode: ProcCode === "d" ? "D" : ProcCode })}
            />
          </div>
          <TextField
            label="Abbreviation"
            required
            maxLength={50}
            value={draft.AbbrDesc}
            onChange={(AbbrDesc) => set({ AbbrDesc })}
          />
          <TextField
            label="Description"
            required
            isWide
            maxLength={255}
            value={draft.Descript}
            onChange={(Descript) => set({ Descript })}
          />
          <ChoiceField
            label="Category"
            value={draft.ProcCat}
            choices={categories.map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }))}
            onChange={(ProcCat) => set({ ProcCat })}
          />
          <ChoiceField
            label="Paint Type"
            value={draft.PaintType}
            choices={choices(paintTypes)}
            onChange={(PaintType) => set({ PaintType })}
          />
          {!isMedical && (
            <ChoiceField
              label="Treatment Area"
              value={draft.TreatArea}
              choices={choices(treatAreas)}
              onChange={(TreatArea) => set({ TreatArea })}
            />
          )}
        </Fields>
        <div className={styles.checks}>
          <CheckField
            label="Do not usually bill to Ins"
            checked={draft.NoBillIns}
            onChange={(NoBillIns) => set({ NoBillIns })}
          />
          <CheckField
            label="Is Hygiene procedure"
            checked={draft.IsHygiene}
            onChange={(IsHygiene) => set({ IsHygiene })}
          />
          <CheckField
            label="Is Prosthesis (crown, bridge, denture, RPD)"
            checked={draft.IsProsth}
            onChange={(IsProsth) => set({ IsProsth })}
          />
        </div>
      </div>
    </Panel>
  );
}
