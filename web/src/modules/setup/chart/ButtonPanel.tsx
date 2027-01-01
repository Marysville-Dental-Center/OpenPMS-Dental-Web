// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Procedure Button (FormProcButtonEdit.cs): its codes with their visits, its auto codes, its picture.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { defsOf, type Lists } from "../../../app/lists";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { PickManyField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import { CodesField } from "../CodesField";
import { codeOf } from "../codes";
import { EditList } from "../EditList";
import { RecordPanel } from "../RecordPanel";
import styles from "./Chart.module.css";
import { Picture, pictureFrom } from "./Picture";
import { type ButtonCode, type ButtonDraft, buttonFault } from "./rules";

export type Given = Lists<
  "ProcButtons" | "ProcButtonItems" | "AutoCodes" | "AutoCodeItems" | "ProcedureCodes" | "Defs"
>;
export type ProcButton = Given["ProcButtons"][number];

interface PanelProps {
  lists: Given;
  readOnly: boolean;
  onClose: () => void;
}

export function LoadedButton({ row, ...props }: PanelProps & { row: ProcButton }) {
  const { data, error, refetch } = useApi("getProcButtonWhole", { Path: { ProcButtonNum: row.ProcButtonNum } });
  const [first, setFirst] = useState<typeof data>(undefined);
  // What is saved by others meanwhile doesn't change what one is editing.
  if (data && !first) setFirst(data);
  if (first) return <ButtonPanel {...props} whole={first.data} etag={first.etag} />;
  return (
    <Panel title="Edit Procedure Button" about={row.Description} onClose={props.onClose}>
      {error ? (
        <Failed title={troubleOf(error).title} onRetry={() => void refetch()}>
          <p>{troubleOf(error).text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

export function ButtonPanel({
  whole,
  etag,
  lists,
  readOnly,
  onClose,
}: PanelProps & { whole: Schemas["ProcButtonWhole"]; etag: string | null }) {
  const key = whole.ProcButtonNum ?? 0;
  const { save, isSaving } = useSave("saveProcButton");
  const erase = useSave("deleteProcButton");
  const again = useListsAgain();
  const ask = useAsk();
  const [fault, setFault] = useState<string | null>(null);
  const categories = defsOf(lists.Defs, "ProcButtonCats", { withHidden: true }).filter(
    ({ IsHidden, DefNum }) => !IsHidden || DefNum === whole.Category,
  );
  const nameOf = (autoCode: number) =>
    lists.AutoCodes.find(({ AutoCodeNum }) => AutoCodeNum === autoCode)?.Description ?? "";
  const store = async ({ codes, autoCodes, ...draft }: ButtonDraft) => {
    const saved = await save(
      {
        Body: {
          ...(key && { ProcButtonNum: key }),
          ...draft,
          Codes: codes.map(({ code, visit }) => ({ CodeNum: code, Visit: Number(visit) || null })),
          AutoCodeNums: [...autoCodes],
        },
      },
      { etag },
    );
    again("ProcButtons", "ProcButtonItems");
    return saved.ok ? null : faultText(saved.error);
  };
  const remove = async () => {
    const text = "It is gone from everybody's Chart.";
    if (!(await ask({ title: "Delete this button?", text, yes: "Delete", isDanger: true }))) return;
    const saved = await erase.save({ Path: { ProcButtonNum: key } }, { etag });
    again("ProcButtons", "ProcButtonItems");
    if (saved.ok) onClose();
    else setFault(faultText(saved.error));
  };
  return (
    <RecordPanel<ButtonDraft>
      title={key ? "Edit Procedure Button" : "Add Procedure Button"}
      first={{
        Description: whole.Description ?? "",
        Category: whole.Category ?? categories[0]?.DefNum ?? 0,
        ButtonImage: whole.ButtonImage ?? "",
        IsMultiVisit: whole.IsMultiVisit ?? false,
        codes: (whole.Codes ?? []).map(({ CodeNum = 0, Visit }) => ({
          code: CodeNum,
          visit: Visit ? String(Visit) : "",
        })),
        autoCodes: whole.AutoCodeNums ?? [],
      }}
      readOnly={readOnly}
      faultOf={(draft) => buttonFault(draft, lists.AutoCodeItems, nameOf)}
      onSave={store}
      isSaving={isSaving}
      onClose={onClose}
      buttons={() =>
        key > 0 &&
        !readOnly && (
          <Button kind="danger" busy={erase.isSaving} onPress={() => void remove()}>
            Delete
          </Button>
        )
      }
      fields={(draft) => [
        { kind: "text", name: "Description", label: "Description", required: true },
        {
          kind: "choice",
          name: "Category",
          label: "Category",
          choices: categories.map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName })),
        },
        {
          kind: "own",
          label: "image",
          show: (_, set) => (
            <ImageField
              image={draft.ButtonImage}
              others={lists.ProcButtons.map(({ ButtonImage }) => ButtonImage)}
              readOnly={readOnly}
              onChange={(ButtonImage) => set({ ButtonImage })}
            />
          ),
        },
        {
          kind: "own",
          label: "codes",
          show: (_, set) => (
            <ButtonCodes
              codes={draft.codes}
              all={lists.ProcedureCodes}
              readOnly={readOnly}
              onChange={(codes) => set({ codes })}
            />
          ),
        },
        {
          kind: "own",
          label: "auto codes",
          show: (_, set) => (
            <PickManyField
              label="Auto Codes"
              things="auto codes"
              none="None"
              readOnly={readOnly}
              showHidden="Show hidden"
              values={new Set(draft.autoCodes)}
              choices={lists.AutoCodes.map(({ AutoCodeNum, Description, IsHidden }) => ({
                value: AutoCodeNum,
                text: Description,
                isHidden: IsHidden,
              }))}
              onChange={(next) => set({ autoCodes: [...next] })}
            />
          ),
        },
        {
          kind: "switch",
          name: "IsMultiVisit",
          label: "Group for multiple visits",
          hint: "Done ones show as In Process until all are complete",
        },
      ]}
    >
      {fault && <p role="alert">{fault}</p>}
    </RecordPanel>
  );
}

function ImageField({
  image,
  others,
  readOnly,
  onChange,
}: {
  image: string;
  /** Those that the practice has already. */
  others: readonly string[];
  readOnly: boolean;
  onChange: (image: string) => void;
}) {
  const [fault, setFault] = useState<string | null>(null);
  const known = [...new Set(others)].filter(Boolean);
  const take = async (file: File | undefined) => {
    if (!file) return;
    const found = await pictureFrom(file);
    if ("fault" in found) return setFault(found.fault);
    setFault(null);
    onChange(found.image);
  };
  return (
    <fieldset className={styles.stack} disabled={readOnly}>
      <legend>Image (20x20)</legend>
      <div className={styles.line}>
        <Picture image={image} />
        {image ? (
          !readOnly && <Button onPress={() => onChange("")}>Clear</Button>
        ) : (
          <span className={styles.quiet}>None</span>
        )}
      </div>
      {!readOnly && (
        <>
          {known.length > 0 && (
            <div className={styles.line}>
              {known.map((one, at) => (
                <button
                  key={one}
                  type="button"
                  className={styles.picture}
                  aria-label={`Picture ${at + 1} of other buttons`}
                  aria-pressed={one === image}
                  onClick={() => onChange(one)}
                >
                  <Picture image={one} />
                </button>
              ))}
            </div>
          )}
          <label className={styles.stack}>
            Import
            <input type="file" accept="image/*" onChange={(event) => void take(event.target.files?.[0])} />
          </label>
        </>
      )}
      {fault && <p role="alert">{fault}</p>}
    </fieldset>
  );
}

function ButtonCodes({
  codes,
  all,
  readOnly,
  onChange,
}: {
  codes: readonly ButtonCode[];
  all: Given["ProcedureCodes"];
  readOnly: boolean;
  onChange: (codes: readonly ButtonCode[]) => void;
}) {
  const codeWith = (key: number) => all.find(({ CodeNum }) => CodeNum === key);
  const add = ([code = ""]: readonly string[]) => {
    const found = codeOf(all, code);
    if (found) onChange([...codes, { code: found.CodeNum, visit: "" }]);
  };
  return (
    <section aria-label="Codes of the button" className={styles.stack}>
      {codes.length > 0 && (
        <EditList
          label="Codes of the button"
          rows={codes.map((one, at) => ({ ...one, at }))}
          columns={[
            {
              id: "code",
              head: "Code",
              kind: "show",
              show: ({ code }) => `${codeWith(code)?.ProcCode ?? ""} ${codeWith(code)?.AbbrDesc ?? ""}`,
            },
            {
              id: "visit",
              head: "Visit",
              width: "5rem",
              kind: "show",
              show: ({ at, code, visit }) => (
                <TextField
                  label={`Visit of ${codeWith(code)?.ProcCode ?? ""}`}
                  labelHidden
                  letters={3}
                  maxLength={2}
                  inputMode="numeric"
                  value={visit}
                  readOnly={readOnly}
                  onChange={(next) =>
                    onChange(codes.map((one, other) => (other === at ? { ...one, visit: next } : one)))
                  }
                />
              ),
            },
          ]}
          rowKey={({ at }) => at}
          nameOf={({ code }) => codeWith(code)?.ProcCode ?? ""}
          {...(!readOnly && {
            onOrder: (keys: readonly number[]) => onChange(keys.flatMap((at) => codes[at] ?? [])),
            menu: ({ at }: { at: number }) => [
              { text: "Delete", onSelect: () => onChange(codes.filter((_, other) => other !== at)) },
            ],
          })}
        />
      )}
      {!readOnly && <CodesField label="Procedure Codes" codes={all} value={[]} onChange={add} />}
    </section>
  );
}
