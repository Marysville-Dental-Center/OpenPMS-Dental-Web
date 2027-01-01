// SPDX-License-Identifier: AGPL-3.0-or-later
// Quick buttons, row by row as in the Chart (FormProcButtons.cs, FormProcButtonQuickEdit.cs).
import { useState } from "react";
import { useApi } from "../../../app/data";
import type { ListRows } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { Failed, Loading } from "../../../ui/States";
import { CodesField } from "../CodesField";
import { RecordPanel } from "../RecordPanel";
import { useTable } from "../table";
import styles from "./Chart.module.css";
import { placeIn, type Quick, quickRows } from "./rules";

type Codes = readonly ListRows["ProcedureCodes"][];

const table = {
  lists: [],
  key: "ProcButtonQuickNum",
  get: "getProcButtonQuick",
  create: "createProcButtonQuick",
  update: "updateProcButtonQuick",
  remove: "deleteProcButtonQuick",
} as const;

export function QuickButtons({ codes, readOnly }: { codes: Codes; readOnly: boolean }) {
  const { data, error, refetch } = useApi(
    "listProcButtonQuicks",
    { Query: { Limit: 1000 } },
    { old: { types: ["procbuttonquick.*"] } },
  );
  const { open, close } = useSidePanel();
  const quicks = data?.data.Items ?? [];
  const rows = quickRows(quicks);
  if (!data)
    return error ? (
      <Failed title={troubleOf(error).title} onRetry={() => void refetch()}>
        <p>{troubleOf(error).text}</p>
      </Failed>
    ) : (
      <Loading>Reading the quick buttons</Loading>
    );
  const edit = (quick: Quick | undefined, row: number) =>
    void open(
      <QuickPanel
        key={quick?.ProcButtonQuickNum ?? 0}
        quick={quick}
        place={placeIn(quicks, row)}
        codes={codes}
        readOnly={readOnly}
        onSaved={() => void refetch()}
        onClose={close}
      />,
      { name: "quick button" },
    );
  const last = rows.at(-1)?.row ?? -1;
  return (
    <section aria-label="Quick Buttons" className={styles.stack}>
      <p className={styles.quiet}>Row by row as in the Chart. A label is only a word between them.</p>
      {rows.map(({ row, quicks: some }) => (
        <div key={row} className={styles.line}>
          {some.map((quick) => (
            <button
              key={quick.ProcButtonQuickNum}
              type="button"
              className={quick.IsLabel ? styles.label : styles.quick}
              onClick={() => edit(quick, row)}
            >
              {quick.Description?.trim() || "(a gap)"}
              {quick.IsLabel && <span className="only-read"> (label)</span>}
            </button>
          ))}
          {!readOnly && (
            <Button kind="subtle" icon="add" iconOnly onPress={() => edit(undefined, row)}>
              {`Add to row ${row + 1}`}
            </Button>
          )}
        </div>
      ))}
      {!readOnly && (
        <div>
          <Button icon="add" onPress={() => edit(undefined, last + 1)}>
            Add a row
          </Button>
        </div>
      )}
    </section>
  );
}

interface Draft {
  Description: string;
  CodeValue: string;
  Surf: string;
  IsLabel: boolean;
}

function QuickPanel({
  quick,
  place,
  codes,
  readOnly,
  onSaved,
  onClose,
}: {
  quick: Quick | undefined;
  place: { YPos: number; ItemOrder: number };
  codes: Codes;
  readOnly: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { save, remove, isSaving } = useTable<"ProcButtonQuickNum", Quick>(table);
  const [fault, setFault] = useState<string | null>(null);
  const ask = useAsk();
  const first: Draft = {
    Description: quick?.Description ?? "",
    CodeValue: quick?.CodeValue ?? "",
    Surf: quick?.Surf ?? "",
    IsLabel: quick?.IsLabel ?? false,
  };
  const erase = async () => {
    if (!quick) return;
    const text = "The others of its row close up.";
    if (!(await ask({ title: "Delete this quick button?", text, yes: "Delete", isCareful: true }))) return;
    const wrong = await remove(quick);
    onSaved();
    if (wrong === null) onClose();
    else setFault(wrong);
  };
  return (
    <RecordPanel<Draft>
      title={quick ? "Edit Quick Button" : "Add Quick Button"}
      about={quick ? undefined : `Row ${place.YPos + 1}`}
      first={first}
      readOnly={readOnly}
      faultOf={() => null}
      onSave={async (draft) => {
        const change = Object.fromEntries(
          Object.entries(draft).filter(([name, value]) => !quick || value !== first[name as keyof Draft]),
        );
        const wrong = await save(quick, quick ? change : { ...change, ...place });
        onSaved();
        return wrong;
      }}
      isSaving={isSaving}
      onClose={onClose}
      buttons={() =>
        quick &&
        !readOnly && (
          <Button kind="danger" busy={isSaving} onPress={() => void erase()}>
            Delete
          </Button>
        )
      }
      fields={(draft) => [
        { kind: "text", name: "Description", label: "Description", hint: "May be blank, for a gap between buttons" },
        { kind: "switch", name: "IsLabel", label: "Display as label" },
        {
          kind: "own",
          label: "code",
          isOff: draft.IsLabel,
          show: (_, set) => (
            <CodesField
              label="Procedure Code"
              isOne
              codes={codes}
              readOnly={readOnly}
              value={draft.CodeValue ? [draft.CodeValue] : []}
              onChange={([CodeValue = ""]) => set({ CodeValue })}
            />
          ),
        },
        { kind: "text", name: "Surf", label: "Surfaces", isOff: draft.IsLabel, hint: "For example MO" },
      ]}
    >
      {fault && <p role="alert">{fault}</p>}
    </RecordPanel>
  );
}
