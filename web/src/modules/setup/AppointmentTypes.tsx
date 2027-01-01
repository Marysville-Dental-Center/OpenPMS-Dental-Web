// SPDX-License-Identifier: AGPL-3.0-or-later
// Appointment Types (FormApptTypes.cs, FormApptTypeEdit.cs): what a kind of visit brings with it. The list is saved as a whole.
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { defsOf, type Lists, prefOf, useLists } from "../../app/lists";
import { useSidePanel } from "../../app/panel";
import { useRights } from "../../app/rights";
import { type Screen, useSave } from "../../app/saving";
import { Card } from "../../ui/Card";
import { fromArgb } from "../../ui/colors";
import { useAsk } from "../../ui/Dialog";
import { CheckField, SwitchField } from "../../ui/Field";
import { Segments } from "../../ui/Segments";
import { Empty } from "../../ui/States";
import { faultText, useListsAgain, useSaid } from "./asking";
import { CodesField } from "./CodesField";
import { codesIn, codesTo } from "./codes";
import { type EditColumn, EditList } from "./EditList";
import { ListPage } from "./ListPage";
import { PatternField } from "./PatternField";
import { fromFives, stepOf, toFives } from "./pattern";
import { RecordPanel } from "./RecordPanel";
import styles from "./Setup.module.css";

type Type = Schemas["AppointmentType"];
type Item = Schemas["AppointmentTypeListItem"];
type Practice = Lists<"ProcedureCodes" | "Defs" | "Prefs">;
const all: Screen = { name: "getAllAppointmentTypes", inputs: {} };

export const itemOf = (row: Type): Item => ({
  AppointmentTypeNum: row.AppointmentTypeNum ?? null,
  AppointmentTypeName: row.AppointmentTypeName ?? "",
  AppointmentTypeColor: row.AppointmentTypeColor ?? 0,
  IsHidden: row.IsHidden ?? false,
  Pattern: row.Pattern ?? "",
  CodeStr: row.CodeStr ?? "",
  CodeStrRequired: row.CodeStrRequired ?? "",
  RequiredProcCodesNeeded: row.RequiredProcCodesNeeded ?? "None",
  BlockoutTypes: row.BlockoutTypes ?? "",
});

/** With the first required procedure all are needed, until somebody says that one is enough. Without any nothing is. */
export function withRequired(item: Item, codes: readonly string[]): Item {
  const needed = item.RequiredProcCodesNeeded === "None" ? "All" : item.RequiredProcCodesNeeded;
  return {
    ...item,
    CodeStrRequired: codesTo(codes),
    RequiredProcCodesNeeded: codes.length === 0 ? "None" : needed,
  };
}

export const typeFault = ({ CodeStr, CodeStrRequired, BlockoutTypes }: Item): string | null => {
  if (CodeStr.length > 4000 || CodeStrRequired.length > 4000) return "There are too many procedures.";
  return BlockoutTypes.length > 255 ? "There are too many blockout types." : null;
};

const fresh: Item = itemOf({});

export function AppointmentTypes() {
  const answer = useApi("getAllAppointmentTypes", {});
  const { lists, error, refetch } = useLists("ProcedureCodes", "Defs", "Prefs");
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const replace = useSave("replaceAppointmentTypes");
  const again = useListsAgain();
  const said = useSaid();
  const sure = useAsk();
  const allowed = missing("Setup");
  const readOnly = Boolean(allowed.needs || allowed.why);
  const data = answer.data?.data;
  const rows = data?.Items ?? [];
  const step = stepOf(prefOf(lists?.Prefs ?? [], "AppointmentTimeIncrement"));
  const keyOf = (row: Type) => row.AppointmentTypeNum ?? 0;

  const put = async (Items: readonly Item[], more: object = {}) => {
    const saved = await replace.save(
      { Body: { Items: [...Items], ...more } },
      { etag: answer.data?.etag, screens: [all] },
    );
    if (saved.ok) again("AppointmentTypes", "Prefs");
    return saved;
  };
  const save = async (row: Type | undefined, item: Item): Promise<string | null> => {
    const isColored = row && item.AppointmentTypeColor !== (row.AppointmentTypeColor ?? 0);
    const text = "Would you like to update all future appointments of this type to the new color?";
    const recolors = isColored && (await sure({ title: "The new color", text, yes: "Update them", no: "Leave them" }));
    const sent = { ...item, ...(recolors && { UpdateFutureAppointmentColor: true }) };
    const others = rows.map((one) => (one === row ? sent : itemOf(one)));
    const saved = await put(row ? others : [...others, sent]);
    return saved.ok ? null : faultText(saved.error);
  };
  const remove = async (row: Type) => {
    if (
      !(await sure({ title: "Delete Appointment Type?", text: row.AppointmentTypeName, yes: "Delete", isDanger: true }))
    )
      return;
    if (said(await put(rows.filter((one) => one !== row).map(itemOf)), `${row.AppointmentTypeName} is deleted.`))
      close();
  };
  const edit = (row?: Type) => {
    if (!lists) return;
    void open(
      <RecordPanel
        title={row ? "Appointment Type Edit" : "New Appointment Type"}
        first={row ? itemOf(row) : fresh}
        readOnly={readOnly}
        faultOf={typeFault}
        onSave={(item) => save(row, item)}
        isSaving={replace.isSaving}
        onClose={close}
        fields={() => [
          { kind: "text", name: "AppointmentTypeName", label: "Name" },
          { kind: "color", name: "AppointmentTypeColor", label: "Color", mayBeNone: true },
          {
            kind: "own",
            label: "more",
            show: (item, set) => <More {...{ item, set, step, readOnly }} practice={lists} />,
          },
          { kind: "switch", name: "IsHidden", label: "Hidden" },
        ]}
      />,
    );
  };
  const columns: readonly EditColumn<Type>[] = [
    { id: "name", head: "Name", kind: "show", show: (row) => row.AppointmentTypeName || "(no name)" },
    {
      id: "color",
      head: "Color",
      width: "5rem",
      kind: "show",
      show: (row) => (
        <span className={styles.swatch} style={{ backgroundColor: fromArgb(row.AppointmentTypeColor ?? 0) }} />
      ),
    },
    {
      id: "time",
      head: "Time",
      kind: "show",
      isExtra: true,
      show: (row) => (row.Pattern ? `${row.Pattern.length * 5} minutes` : "By its procedures"),
    },
    {
      id: "codes",
      head: "Procedures",
      kind: "show",
      isExtra: true,
      show: (row) => codesIn(row.CodeStr ?? "").join(", "),
    },
    { id: "hidden", head: "Hidden", width: "5rem", kind: "show", show: (row) => (row.IsHidden ? "Hidden" : "") },
  ];
  return (
    <>
      <ListPage
        title="Appointment Types"
        where="Setup > Appointments"
        isReady={data !== undefined && lists !== undefined}
        error={data ? error : answer.error}
        onRetry={() => {
          refetch();
          void answer.refetch();
        }}
        allowed={allowed}
        onAdd={() => edit()}
      >
        {rows.length === 0 ? (
          <Empty title="There are no types yet" />
        ) : (
          <EditList
            label="Appointment Types"
            rows={rows}
            columns={columns}
            rowKey={keyOf}
            nameOf={(row) => row.AppointmentTypeName ?? ""}
            isQuiet={(row) => row.IsHidden === true}
            onOpen={edit}
            onOrder={
              readOnly
                ? undefined
                : (numbers) =>
                    void put(numbers.flatMap((number) => rows.filter((row) => keyOf(row) === number)).map(itemOf)).then(
                      said,
                    )
            }
            menu={(row) => [
              { text: "Edit", icon: "edit", onSelect: () => edit(row) },
              { text: "Delete", icon: "remove", isDanger: true, ...allowed, onSelect: () => void remove(row) },
            ]}
          />
        )}
      </ListPage>
      {data && (
        <Card title="When an appointment is made">
          <div>
            <SwitchField
              label="New appointments prompt for appointment type"
              checked={data.AppointmentTypeShowPrompt}
              why={readOnly ? "You may look at it only." : undefined}
              onChange={(AppointmentTypeShowPrompt) =>
                void put(rows.map(itemOf), { AppointmentTypeShowPrompt }).then(said)
              }
            />
            <SwitchField
              label="Warn users before disassociating procedures from an appointment"
              checked={data.AppointmentTypeShowWarning}
              why={readOnly ? "You may look at it only." : undefined}
              onChange={(AppointmentTypeShowWarning) =>
                void put(rows.map(itemOf), { AppointmentTypeShowWarning }).then(said)
              }
            />
          </div>
        </Card>
      )}
    </>
  );
}

/** Its time, what it adds, what it needs, and where it may stand. */
function More({
  item,
  set,
  step,
  readOnly,
  practice,
}: {
  item: Item;
  set: (change: Partial<Item>) => void;
  /** Of the book, in minutes. */
  step: number;
  readOnly: boolean;
  practice: Practice;
}) {
  const blockouts = codesIn(item.BlockoutTypes).map(Number);
  return (
    <div className={styles.column}>
      <PatternField
        label="Time"
        steps={fromFives(item.Pattern, step)}
        minutes={step}
        none="Use procedure time pattern"
        readOnly={readOnly}
        onChange={(steps) => set({ Pattern: toFives(steps, step) })}
      />
      <div className={styles.beside}>
        <CodesField
          label="Procedures to Add to Appointment"
          codes={practice.ProcedureCodes}
          value={codesIn(item.CodeStr)}
          readOnly={readOnly}
          onChange={(codes) => set({ CodeStr: codesTo(codes) })}
        />
        <div className={styles.column}>
          <CodesField
            label="Required Procedures"
            codes={practice.ProcedureCodes}
            value={codesIn(item.CodeStrRequired)}
            readOnly={readOnly}
            onChange={(codes) => set(withRequired(item, codes))}
          />
          {item.CodeStrRequired && !readOnly && (
            <Segments
              label="How many of them"
              value={item.RequiredProcCodesNeeded}
              segments={[
                { value: "AtLeastOne", text: "At Least One" },
                { value: "All", text: "All" },
              ]}
              onChange={(RequiredProcCodesNeeded) => set({ RequiredProcCodesNeeded })}
            />
          )}
        </div>
      </div>
      <fieldset className={styles.ticks} disabled={readOnly}>
        <legend>Allowed Blockout Types</legend>
        {defsOf(practice.Defs, "BlockoutTypes", { withHidden: true })
          // Where nobody may schedule at all, no type may either.
          .filter((one) => !one.ItemValue.includes("NS"))
          .filter((one) => !one.IsHidden || blockouts.includes(one.DefNum))
          .map(({ DefNum, ItemName }) => (
            <CheckField
              key={DefNum}
              label={ItemName}
              checked={blockouts.includes(DefNum)}
              onChange={(isOn) =>
                set({
                  BlockoutTypes: (isOn ? [...blockouts, DefNum] : blockouts.filter((one) => one !== DefNum)).join(","),
                })
              }
            />
          ))}
      </fieldset>
    </div>
  );
}
