// SPDX-License-Identifier: AGPL-3.0-or-later
// Auto Codes (FormAutoCode.cs, FormAutoCodeEdit.cs, FormAutoItemEdit.cs): which code is taken, by tooth, surfaces and the like.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { type Lists, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { faultText, useListsAgain, useSaid } from "../asking";
import { CodesField } from "../CodesField";
import { codeOf } from "../codes";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { RecordPanel } from "../RecordPanel";
import styles from "./Chart.module.css";
import { type CodeItem, type Condition, itemsFault, kindsOfCondition, otherWith } from "./rules";

type Given = Lists<"AutoCodes" | "AutoCodeItems" | "ProcedureCodes">;
type AutoCode = Given["AutoCodes"][number];

export function AutoCodes() {
  const { lists, error, refetch } = useLists("AutoCodes", "AutoCodeItems", "ProcedureCodes");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const reset = useSave("resetAutoCodes");
  const again = useListsAgain();
  const said = useSaid();
  const ask = useAsk();
  const edit = (row?: AutoCode) =>
    lists &&
    void open(
      row ? (
        <Loaded key={row.AutoCodeNum} row={row} lists={lists} readOnly={!may("Setup")} onClose={close} />
      ) : (
        <CodePanel key={0} whole={undefined} etag={null} lists={lists} readOnly={false} onClose={close} />
      ),
    );
  const setDefaults = async () => {
    const text =
      "This tool will delete all current auto codes and then add in the default auto codes. Any procedure buttons associated with the current auto codes will be dissociated and will need to be reassociated manually. Continue?";
    if (!(await ask({ title: "Back to the default auto codes?", text, yes: "Replace all", isDanger: true }))) return;
    said(await reset.save({ Body: { CodeSystem: "CDT" } }), "The default auto codes are there.");
    again("AutoCodes", "AutoCodeItems", "AutoCodeConds", "ProcButtonItems");
  };
  const rows = (lists?.AutoCodes ?? []).toSorted((one, other) => one.Description.localeCompare(other.Description));
  return (
    <ListPage
      title="Auto Codes"
      where="Setup > Chart"
      about="Which code is taken, by the tooth and the number of surfaces."
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={missing("Setup")}
      onAdd={() => edit()}
      actions={
        <MenuButton
          label="More for auto codes"
          entries={[
            {
              text: "Back to the defaults",
              isDanger: true,
              ...missing("SecurityAdmin"),
              onSelect: () => void setDefaults(),
            },
          ]}
        >
          More
        </MenuButton>
      }
    >
      <EditList
        label="Auto codes"
        rows={rows}
        columns={[
          { id: "name", head: "Description", kind: "show", show: (row) => row.Description },
          {
            id: "count",
            head: "Codes",
            kind: "show",
            show: (row) => lists?.AutoCodeItems.filter((one) => one.AutoCodeNum === row.AutoCodeNum).length,
          },
          { id: "hidden", head: "Hidden", kind: "show", show: (row) => row.IsHidden && <Mark>Hidden</Mark> },
        ]}
        rowKey={(row) => row.AutoCodeNum}
        nameOf={(row) => row.Description}
        isQuiet={(row) => row.IsHidden}
        onOpen={edit}
      />
    </ListPage>
  );
}

interface PanelProps {
  lists: Given;
  readOnly: boolean;
  onClose: () => void;
}

function Loaded({ row, ...props }: PanelProps & { row: AutoCode }) {
  const { data, error, refetch } = useApi("getAutoCodeWhole", { Path: { AutoCodeNum: row.AutoCodeNum } });
  const [first, setFirst] = useState<typeof data>(undefined);
  // What is saved by others meanwhile doesn't change what one is editing.
  if (data && !first) setFirst(data);
  if (first) return <CodePanel {...props} whole={first.data} etag={first.etag} />;
  return (
    <Panel title="Edit Auto Code" about={row.Description} onClose={props.onClose}>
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

interface Draft {
  Description: string;
  IsHidden: boolean;
  LessIntrusive: boolean;
  items: readonly CodeItem[];
}

function CodePanel({
  whole,
  etag,
  lists,
  readOnly,
  onClose,
}: PanelProps & { whole: Schemas["AutoCodeWhole"] | undefined; etag: string | null }) {
  const key = whole?.AutoCodeNum ?? 0;
  const { save, isSaving } = useSave("saveAutoCode");
  const erase = useSave("deleteAutoCode");
  const again = useListsAgain();
  const ask = useAsk();
  const [fault, setFault] = useState<string | null>(null);
  const store = async ({ items, ...draft }: Draft) => {
    const saved = await save(
      {
        Body: {
          ...(key && { AutoCodeNum: key }),
          ...draft,
          Items: items.map(({ item, code, conditions }) => ({
            ...(item && { AutoCodeItemNum: item }),
            CodeNum: code,
            Conditions: [...conditions],
          })),
        },
      },
      { etag },
    );
    again("AutoCodes", "AutoCodeItems", "AutoCodeConds");
    return saved.ok ? null : faultText(saved.error);
  };
  const remove = async () => {
    const text = "Not while a procedure button uses it.";
    if (!(await ask({ title: "Delete this auto code?", text, yes: "Delete", isDanger: true }))) return;
    const saved = await erase.save({ Path: { AutoCodeNum: key } }, { etag });
    again("AutoCodes", "AutoCodeItems", "AutoCodeConds");
    if (saved.ok) onClose();
    else setFault(faultText(saved.error));
  };
  return (
    <RecordPanel<Draft>
      title={key ? "Edit Auto Code" : "Add Auto Code"}
      first={{
        Description: whole?.Description ?? "",
        IsHidden: whole?.IsHidden ?? false,
        LessIntrusive: whole?.LessIntrusive ?? false,
        items: (whole?.Items ?? []).map(({ AutoCodeItemNum = null, CodeNum, Conditions = [] }) => ({
          item: AutoCodeItemNum,
          code: CodeNum ?? 0,
          conditions: Conditions,
        })),
      }}
      readOnly={readOnly}
      faultOf={({ Description, items }) => (Description ? itemsFault(items) : "The Description cannot be blank")}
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
          kind: "switch",
          name: "LessIntrusive",
          label: "Do not check codes in the procedure edit window, but only use this auto code for procedure buttons",
        },
        { kind: "switch", name: "IsHidden", label: "Hidden" },
        {
          kind: "own",
          label: "items",
          show: (_, set) => (
            <Items
              items={draft.items}
              own={key}
              lists={lists}
              readOnly={readOnly}
              onChange={(items) => set({ items })}
            />
          ),
        },
      ]}
    >
      {fault && <p role="alert">{fault}</p>}
    </RecordPanel>
  );
}

function Items({
  items,
  own,
  lists: { ProcedureCodes, AutoCodes: autoCodes, AutoCodeItems },
  readOnly,
  onChange,
}: {
  items: readonly CodeItem[];
  own: number;
  lists: Given;
  readOnly: boolean;
  onChange: (items: readonly CodeItem[]) => void;
}) {
  const [fault, setFault] = useState<string | null>(null);
  const codeWith = (key: number) => ProcedureCodes.find(({ CodeNum }) => CodeNum === key);
  const put = (at: number, change: Partial<CodeItem>) =>
    onChange(items.map((one, other) => (other === at ? { ...one, ...change } : one)));
  const add = ([code = ""]: readonly string[]) => {
    const found = codeOf(ProcedureCodes, code);
    if (!found) return;
    const other = otherWith(found.CodeNum, own, AutoCodeItems, autoCodes);
    setFault(
      other
        ? `That procedure code is already in use in a different Auto Code: ${other}. Not allowed to use it here.`
        : null,
    );
    if (!other) onChange([...items, { item: null, code: found.CodeNum, conditions: [] }]);
  };
  return (
    <section aria-label="Codes and conditions" className={styles.stack}>
      <h3>Codes and conditions</h3>
      {items.map(({ code, conditions }, at) => {
        const name = codeWith(code)?.ProcCode ?? "";
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a code can stand there twice, with other conditions
          <fieldset key={at} className={styles.item}>
            <legend>{`${name} ${codeWith(code)?.Descript ?? ""}`}</legend>
            {kindsOfCondition.map((kind) => {
              const now = kind.conditions.find((one) => conditions.includes(one));
              return (
                <ChoiceField<Condition | "">
                  key={kind.name}
                  label={kind.name}
                  value={now ?? ""}
                  readOnly={readOnly}
                  choices={[
                    { value: "", text: "No matter" },
                    ...kind.conditions.map((value) => ({ value, text: value })),
                  ]}
                  onChange={(next) =>
                    put(at, {
                      conditions: [
                        ...conditions.filter((one) => !kind.conditions.includes(one)),
                        ...(next ? [next] : []),
                      ],
                    })
                  }
                />
              );
            })}
            {!readOnly && (
              <Button icon="close" iconOnly onPress={() => onChange(items.filter((_, other) => other !== at))}>
                {`Take away ${name}`}
              </Button>
            )}
          </fieldset>
        );
      })}
      {fault && <p role="alert">{fault}</p>}
      {!readOnly && <CodesField label="Codes" codes={ProcedureCodes} value={[]} onChange={add} />}
    </section>
  );
}
