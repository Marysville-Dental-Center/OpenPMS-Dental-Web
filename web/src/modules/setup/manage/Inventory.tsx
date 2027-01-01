// SPDX-License-Identifier: AGPL-3.0-or-later
// Inventory Setup (FormInventorySetup.cs), and which materials a procedure uses by default (FormSupplyProcCodes.cs).

import { useState } from "react";
import { ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useSettled } from "../../../app/usePatientSearch";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { TextField } from "../../../ui/Field";
import { Loading } from "../../../ui/States";
import { faultText } from "../asking";
import { CodesField } from "../CodesField";
import { type Code, codeOf } from "../codes";
import { changedSince } from "../draft";
import { EditList } from "../EditList";
import { RecordPanel } from "../RecordPanel";
import styles from "../Setup.module.css";
import { useWhole } from "../whole";
import { PreferencePage } from "./PreferencePage";
import { inventoryPage } from "./pages";

export const Inventory = () => (
  <PreferencePage page={inventoryPage} where="Setup > Manage > Inventory">
    <Materials />
  </PreferencePage>
);

type Supply = Required<Pick<Schemas["Supply"], "SupplyNum" | "Descript" | "CatalogNumber">>;
interface Material {
  supply: number;
  /** As it is typed. */
  quantity: string;
}
export const quantityIn = (text: string): number | null => {
  const read = Number(text.trim());
  const rounded = Math.round(read * 100) / 100;
  return text.trim() && Number.isFinite(read) && rounded > 0 ? rounded : null;
};

const materialsIn = (rows: readonly Schemas["SupplyProcCode"][]): readonly Material[] =>
  rows
    .toSorted((one, other) => (one.ItemOrder ?? 0) - (other.ItemOrder ?? 0))
    .map((one) => ({ supply: one.SupplyNum ?? 0, quantity: String(one.Quantity) }));

function Materials() {
  const { lists, error } = useLists("ProcedureCodes");
  const materials = useWhole("listSupplyProcCodes", {}, { types: ["supplyproccode.*"] });
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const allowed = missing("Setup");
  const byCode = new Map<number, NonNullable<typeof materials.rows>[number][]>();
  for (const one of materials.rows ?? [])
    if (one.CodeNum) byCode.set(one.CodeNum, [...(byCode.get(one.CodeNum) ?? []), one]);
  const rows = (lists?.ProcedureCodes ?? [])
    .filter(({ CodeNum }) => byCode.has(CodeNum))
    .toSorted((one, other) => one.ProcCode.localeCompare(other.ProcCode, "en-US"));
  const edit = (code?: Code) =>
    lists &&
    void open(
      <MaterialsPanel
        key={code?.CodeNum ?? 0}
        code={code}
        codes={lists.ProcedureCodes}
        first={(now) => materialsIn(byCode.get(now) ?? [])}
        readOnly={Boolean(allowed.needs || allowed.why)}
        onSaved={materials.refetch}
        onClose={close}
      />,
    );
  const wrong = error ?? materials.error;
  return (
    <Card
      title="Default Materials"
      actions={
        <Button icon="add" {...allowed} onPress={() => edit()}>
          Add Code
        </Button>
      }
    >
      <p className={styles.quiet}>What a procedure with the code usually uses.</p>
      {lists && materials.rows ? (
        <EditList<Code>
          label="Codes with materials"
          rows={rows}
          rowKey={({ CodeNum }) => CodeNum}
          nameOf={({ ProcCode }) => ProcCode}
          onOpen={edit}
          columns={[
            { id: "code", head: "Code", width: "7rem", kind: "show", show: ({ ProcCode }) => ProcCode },
            { id: "words", head: "Description", kind: "show", show: ({ Descript }) => Descript },
            {
              id: "count",
              head: "Items",
              width: "5rem",
              kind: "show",
              show: ({ CodeNum }) => byCode.get(CodeNum)?.length,
            },
          ]}
        />
      ) : wrong ? (
        <p role="alert">{faultText(wrong)}</p>
      ) : (
        <Loading />
      )}
    </Card>
  );
}

interface Draft {
  code: string;
  materials: readonly Material[];
}

function MaterialsPanel({
  code,
  codes,
  first,
  readOnly,
  onSaved,
  onClose,
}: {
  code: Code | undefined;
  codes: readonly Code[];
  first: (code: number) => readonly Material[];
  readOnly: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { save, isSaving } = useSave("replaceSupplyProcCodes");
  const [known, setKnown] = useState<ReadonlyMap<number, Supply>>(new Map());
  const [start] = useState(() => (code ? first(code.CodeNum) : []));
  const SupplyNums = start.map(({ supply }) => supply);
  const named = useApi("listSupplies", { Query: { SupplyNums, Limit: 1000 } }, { isOn: SupplyNums.length > 0 });
  const nameOf = (key: number): string => {
    const one = known.get(key) ?? named.data?.data.Items.find(({ SupplyNum }) => SupplyNum === key);
    return one ? [one.CatalogNumber, one.Descript].filter(Boolean).join(" ") : "...";
  };
  const store = async (draft: Draft): Promise<string | null> => {
    const CodeNum = code?.CodeNum ?? codeOf(codes, draft.code)?.CodeNum;
    if (!CodeNum) return "Choose a procedure code first.";
    const Items = draft.materials.map(({ supply, quantity }) => ({
      SupplyNum: supply,
      Quantity: quantityIn(quantity) ?? 0,
    }));
    // The code has no version: what stands there now has to be what was shown.
    try {
      const { data } = await ask("listSupplyProcCodes", { Query: { CodeNum, Limit: 1000 } });
      if (JSON.stringify(materialsIn(data.Items.filter((one) => one.CodeNum === CodeNum))) !== JSON.stringify(start)) {
        onSaved();
        return changedSince;
      }
    } catch (error) {
      return faultText(error);
    }
    const sent = await save({ Body: { CodeNum, Items } });
    onSaved();
    return sent.ok ? null : faultText(sent.error);
  };
  return (
    <RecordPanel<Draft>
      title="Default Materials"
      about={code ? `${code.ProcCode} ${code.Descript}` : undefined}
      first={{ code: code?.ProcCode ?? "", materials: start }}
      readOnly={readOnly}
      isSaving={isSaving}
      faultOf={({ code: chosen, materials }) => {
        const own = code ? undefined : codeOf(codes, chosen);
        if (!code && !own) return "Choose a procedure code first.";
        if (own && first(own.CodeNum).length > 0) return `${own.ProcCode} has materials already. Open it in the list.`;
        if (!code && materials.length === 0) return "Add a supply first.";
        return materials.some(({ quantity }) => quantityIn(quantity) === null)
          ? "Please enter a quantity above 0."
          : null;
      }}
      onSave={store}
      onClose={onClose}
      fields={() => [
        {
          kind: "own",
          label: "Code",
          isOff: code !== undefined,
          show: ({ code: chosen }, set) => (
            <CodesField
              label="Procedure Code"
              isOne
              codes={codes}
              value={chosen ? [chosen] : []}
              onChange={([next = ""]) => set({ code: next })}
            />
          ),
        },
        {
          kind: "own",
          label: "Materials",
          show: ({ materials }, set) => (
            <>
              {materials.map(({ supply, quantity }, at) => (
                <div key={supply} className={styles.line}>
                  <span>{nameOf(supply)}</span>
                  <TextField
                    label={`Quantity of ${nameOf(supply)}`}
                    labelHidden
                    letters={6}
                    inputMode="decimal"
                    readOnly={readOnly}
                    value={quantity}
                    onChange={(next) => set({ materials: materials.with(at, { supply, quantity: next }) })}
                  />
                  {!readOnly && (
                    <Button icon="close" iconOnly onPress={() => set({ materials: materials.toSpliced(at, 1) })}>
                      {`Remove ${nameOf(supply)}`}
                    </Button>
                  )}
                </div>
              ))}
              {materials.length === 0 && <p className={styles.quiet}>No materials.</p>}
              {!readOnly && (
                <FindSupply
                  without={materials.map(({ supply }) => supply)}
                  onPick={(one) => {
                    setKnown(new Map(known).set(one.SupplyNum, one));
                    set({ materials: [...materials, { supply: one.SupplyNum, quantity: "1" }] });
                  }}
                />
              )}
            </>
          ),
        },
      ]}
    />
  );
}

function FindSupply({ without, onPick }: { without: readonly number[]; onPick: (supply: Supply) => void }) {
  const [typed, setTyped] = useState("");
  const Search = useSettled(typed.trim(), 300);
  const found = useApi("listSupplies", { Query: { Search, IsHidden: false, Limit: 8 } }, { isOn: Search.length > 1 });
  const rows = Search.length > 1 ? ((found.data?.data.Items ?? []) as readonly Supply[]) : [];
  return (
    <>
      <TextField
        label="Add a supply"
        type="search"
        placeholder="Name or catalog number"
        letters={28}
        value={typed}
        onChange={setTyped}
      />
      <ul className={styles.found}>
        {rows
          .filter(({ SupplyNum }) => !without.includes(SupplyNum))
          .map((one) => (
            <li key={one.SupplyNum}>
              <Button
                icon="add"
                onPress={() => {
                  onPick(one);
                  setTyped("");
                }}
              >
                {[one.CatalogNumber, one.Descript].filter(Boolean).join(" ")}
              </Button>
            </li>
          ))}
      </ul>
      {found.data && rows.length === 0 && Search.length > 1 && (
        <p className={styles.quiet}>No supply has these words.</p>
      )}
    </>
  );
}
