// SPDX-License-Identifier: AGPL-3.0-or-later
// Automation (FormAutomation.cs, FormAutomationEdit.cs, FormAutomationConditionEdit.cs): what the program does by itself when something
// happens. One trigger has one action, and conditions that all have to hold.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { defsOf, type Lists, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, TextField } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";
import { faultText, useListsAgain } from "../asking";
import { CodesField } from "../CodesField";
import { codesIn, codesTo } from "../codes";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { has } from "../lists/rules";
import { Opened } from "../Opened";
import { RecordPanel } from "../RecordPanel";
import styles from "../Setup.module.css";
import {
  type Action,
  actionsFor,
  actionText,
  automationFault,
  type Condition,
  comparisonsFor,
  conditionFields,
  conditionWith,
  type Draft,
  type Field,
  fieldsFor,
  hasCodes,
  hasMessage,
  sheetOf,
  type Trigger,
  triggers,
} from "./automation";

const names = ["Automations", "Defs", "SheetDefs", "AppointmentTypes", "ProcedureCodes", "Carriers"] as const;
type Given = Lists<(typeof names)[number]>;
type Automation = Given["Automations"][number];

const statuses: readonly { value: Schemas["PatientStatus"]; text: string }[] = [
  { value: "Patient", text: "Patient" },
  { value: "NonPatient", text: "NonPatient" },
  { value: "Inactive", text: "Inactive" },
  { value: "Archived", text: "Archived" },
  { value: "Deceased", text: "Deceased" },
  { value: "Prospective", text: "Prospective" },
];

/** What the action does, in the words of the practice. */
function detailsOf(row: Automation, lists: Given): string {
  const { AutoAction, SheetDefNum, CommType, AppointmentTypeNum } = row;
  const sheet = lists.SheetDefs.find((one) => one.SheetDefNum === SheetDefNum)?.Description;
  if (sheetOf[AutoAction]) return sheet ?? "";
  if (AutoAction === "CreateCommlog")
    return [lists.Defs.find(({ DefNum }) => DefNum === CommType)?.ItemName, row.MessageContent]
      .filter(Boolean)
      .join(". ");
  if (AutoAction === "ChangePatStatus") return row.PatStatus;
  if (AutoAction === "SetApptType")
    return (
      lists.AppointmentTypes.find((one) => one.AppointmentTypeNum === AppointmentTypeNum)?.AppointmentTypeName ?? "none"
    );
  return row.MessageContent;
}

export function Automations() {
  const { lists, error, refetch } = useLists(...names);
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const [typed, setTyped] = useState("");
  const allowed = missing("Setup");
  const readOnly = Boolean(allowed.needs || allowed.why);
  const edit = (row?: Automation) => {
    if (!lists) return;
    void open(
      row ? (
        <Opened
          key={row.AutomationNum}
          name="getAutomationWhole"
          inputs={{ Path: { AutomationNum: row.AutomationNum } }}
          title="Edit Automation"
          about={row.Description}
          onClose={close}
        >
          {(whole, etag) => <AutomationPanel {...{ whole, etag, lists, readOnly }} onClose={close} />}
        </Opened>
      ) : (
        <AutomationPanel key={0} whole={undefined} etag={null} lists={lists} readOnly={false} onClose={close} />
      ),
    );
  };
  const rows = (lists?.Automations ?? [])
    .filter((row) => lists && has([row.Description, row.Autotrigger, row.AutoAction, detailsOf(row, lists)], typed))
    .toSorted((one, other) => one.Description.localeCompare(other.Description, "en-US"));
  return (
    <ListPage
      title="Automation"
      where="Setup > Manage"
      about="One trigger event will cause one action to be taken."
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={allowed}
      onAdd={() => edit()}
    >
      <div className={styles.line}>
        <TextField label="Search" type="search" letters={24} value={typed} onChange={setTyped} />
      </div>
      <EditList
        label="Automations"
        rows={rows}
        rowKey={(row) => row.AutomationNum}
        nameOf={(row) => row.Description}
        onOpen={edit}
        columns={[
          { id: "name", head: "Description", width: "30%", kind: "show", show: (row) => row.Description },
          {
            id: "trigger",
            head: "Trigger",
            kind: "show",
            show: (row) =>
              row.Autotrigger === "ProcedureComplete" ? row.ProcCodes.replaceAll(",", ", ") : row.Autotrigger,
          },
          { id: "action", head: "Action", kind: "show", isExtra: true, show: (row) => actionText(row.AutoAction) },
          {
            id: "details",
            head: "Details",
            kind: "show",
            isExtra: "wide",
            show: (row) => lists && detailsOf(row, lists),
          },
        ]}
      />
      {lists && rows.length === 0 && (
        <p className={styles.quiet}>{typed ? "None of them fits." : "There are none yet."}</p>
      )}
    </ListPage>
  );
}

const draftOf = (whole: Schemas["AutomationWhole"] | undefined): Draft => ({
  Description: whole?.Description ?? "",
  Autotrigger: whole?.Autotrigger ?? "ProcedureComplete",
  ProcCodes: whole?.ProcCodes ?? "",
  AutoAction: whole?.AutoAction ?? "PrintPatientLetter",
  SheetDefNum: whole?.SheetDefNum ?? null,
  CommType: whole?.CommType ?? null,
  MessageContent: whole?.MessageContent ?? "",
  AppointmentTypeNum: whole?.AppointmentTypeNum ?? null,
  PatStatus: whole?.PatStatus ?? "Patient",
  conditions: (whole?.Conditions ?? []).map((one) => ({
    key: one.AutomationConditionNum ?? null,
    CompareField: one.CompareField ?? "Problem",
    Comparison: one.Comparison ?? "None",
    CompareString: one.CompareString ?? "",
  })),
});

function AutomationPanel({
  whole,
  etag,
  lists,
  readOnly,
  onClose,
}: {
  whole: Schemas["AutomationWhole"] | undefined;
  etag: string | null;
  lists: Given;
  readOnly: boolean;
  onClose: () => void;
}) {
  const key = whole?.AutomationNum ?? 0;
  const { save, isSaving } = useSave("saveAutomation");
  const erase = useSave("deleteAutomation");
  const again = useListsAgain();
  const ask = useAsk();
  const [fault, setFault] = useState<string | null>(null);
  const store = async ({ conditions, ...draft }: Draft) => {
    const saved = await save(
      {
        Body: {
          ...(key && { AutomationNum: key }),
          ...draft,
          Conditions: conditions.map(({ key: AutomationConditionNum, ...one }) => ({
            ...(AutomationConditionNum && { AutomationConditionNum }),
            ...one,
            CompareString: one.CompareString.trim(),
          })),
        },
      },
      { etag },
    );
    again("Automations", "AutomationConditions");
    return saved.ok ? null : faultText(saved.error);
  };
  const remove = async () => {
    const text = "Its conditions go with it.";
    if (!(await ask({ title: "Delete this automation?", text, yes: "Delete", isDanger: true }))) return;
    const saved = await erase.save({ Path: { AutomationNum: key } }, { etag });
    again("Automations", "AutomationConditions");
    if (saved.ok) onClose();
    else setFault(faultText(saved.error));
  };
  const typesOf = (now: number | null) =>
    defsOf(lists.Defs, "CommLogTypes", { withHidden: true })
      .filter(({ IsHidden, DefNum }) => !IsHidden || DefNum === now)
      .map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }));
  return (
    <RecordPanel<Draft>
      title={key ? "Edit Automation" : "Add Automation"}
      first={draftOf(whole)}
      readOnly={readOnly}
      isSaving={isSaving}
      faultOf={(draft) => automationFault(draft, lists.ProcedureCodes)}
      onSave={store}
      onClose={onClose}
      buttons={() =>
        key > 0 &&
        !readOnly && (
          <Button kind="danger" busy={erase.isSaving} onPress={() => void remove()}>
            Delete
          </Button>
        )
      }
      fields={({ AutoAction, Autotrigger, SheetDefNum, CommType, AppointmentTypeNum }) => [
        { kind: "text", name: "Description", label: "Description", required: true, maxLength: 1000 },
        {
          kind: "own",
          label: "Trigger",
          show: (_, set) => (
            <ChoiceField
              label="Trigger"
              isWide
              readOnly={readOnly}
              value={Autotrigger}
              choices={triggers.map((value) => ({ value, text: value }))}
              onChange={(next: Trigger) => {
                const [first = AutoAction] = actionsFor(next);
                set({ Autotrigger: next, ...(!actionsFor(next).includes(AutoAction) && { AutoAction: first }) });
              }}
            />
          ),
        },
        {
          kind: "own",
          label: "Procedure Codes",
          isOff: !hasCodes(Autotrigger),
          show: ({ ProcCodes }, set) => (
            <CodesField
              label="Procedure Codes"
              codes={lists.ProcedureCodes}
              value={codesIn(ProcCodes)}
              readOnly={readOnly}
              onChange={(next) => set({ ProcCodes: codesTo(next) })}
            />
          ),
        },
        {
          kind: "own",
          label: "Action",
          show: (_, set) => (
            <ChoiceField
              label="Action"
              isWide
              readOnly={readOnly}
              value={AutoAction}
              choices={actionsFor(Autotrigger).map((value) => ({ value, text: actionText(value) }))}
              // The sheets of one action don't fit another one.
              onChange={(next: Action) => set({ AutoAction: next, SheetDefNum: null })}
            />
          ),
        },
        {
          kind: "choice",
          name: "CommType",
          label: "Commlog Type",
          isWide: true,
          isOff: AutoAction !== "CreateCommlog",
          choices: typesOf(CommType),
        },
        {
          kind: "choice",
          name: "SheetDefNum",
          label: "Sheet Definition",
          isWide: true,
          isOff: !sheetOf[AutoAction],
          hint: "Only sheets of the practice's own, not those that come with the program.",
          choices: lists.SheetDefs.filter(
            (one) => one.SheetType === sheetOf[AutoAction] || (SheetDefNum && one.SheetDefNum === SheetDefNum),
          ).map((one) => ({ value: one.SheetDefNum, text: one.Description })),
        },
        {
          kind: "record",
          name: "AppointmentTypeNum",
          label: "Appointment Type",
          isOff: AutoAction !== "SetApptType",
          choices: lists.AppointmentTypes.filter(
            (one) => !one.IsHidden || one.AppointmentTypeNum === AppointmentTypeNum,
          )
            .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
            .map((one) => ({ value: one.AppointmentTypeNum, text: one.AppointmentTypeName })),
        },
        {
          kind: "choice",
          name: "PatStatus",
          label: "Patient Status",
          isWide: true,
          isOff: AutoAction !== "ChangePatStatus",
          choices: statuses,
        },
        { kind: "note", name: "MessageContent", label: "Message", isOff: !hasMessage(AutoAction) },
        {
          kind: "own",
          label: "Conditions",
          show: ({ conditions }, set) => (
            <Conditions
              all={conditions}
              trigger={Autotrigger}
              lists={lists}
              readOnly={readOnly}
              onChange={(next) => set({ conditions: next })}
            />
          ),
        },
      ]}
    >
      {fault && <p role="alert">{fault}</p>}
    </RecordPanel>
  );
}

function Conditions({
  all,
  trigger,
  lists,
  readOnly,
  onChange,
}: {
  all: readonly Condition[];
  trigger: Trigger;
  lists: Given;
  readOnly: boolean;
  onChange: (all: readonly Condition[]) => void;
}) {
  const put = (at: number, change: Partial<Condition>) =>
    onChange(all.map((one, other) => (other === at ? { ...one, ...change } : one)));
  return (
    <section aria-label="Conditions">
      <h3>Conditions</h3>
      <p className={styles.quiet}>
        {all.length > 0 ? "All of them have to hold." : "Without one it happens each time."}
      </p>
      {all.map((one, at) => {
        const { text, about } = conditionFields[one.CompareField];
        const choices = comparisonsFor(one.CompareField);
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a field can stand there twice
          <fieldset key={at} className={styles.ticks}>
            <legend>{text}</legend>
            <div>
              <ChoiceField
                label="Field"
                readOnly={readOnly}
                value={one.CompareField}
                choices={fieldsFor(trigger, one.CompareField).map((value) => ({
                  value,
                  text: conditionFields[value].text,
                }))}
                onChange={(next: Field) => onChange(all.with(at, conditionWith(one.key, next)))}
              />
              {choices.length > 0 && (
                <ChoiceField
                  label="Comparison"
                  readOnly={readOnly}
                  value={one.Comparison}
                  choices={choices}
                  onChange={(Comparison) => put(at, { Comparison })}
                />
              )}
              <Compared
                one={one}
                lists={lists}
                readOnly={readOnly}
                onChange={(CompareString) => put(at, { CompareString })}
              />
              {!readOnly && (
                <Button icon="close" iconOnly onPress={() => onChange(all.toSpliced(at, 1))}>
                  {`Take away the condition ${text}`}
                </Button>
              )}
            </div>
            {about && <p className={styles.quiet}>{about}</p>}
          </fieldset>
        );
      })}
      {!readOnly && (
        <Button icon="add" onPress={() => onChange([...all, conditionWith(null, "Problem")])}>
          Add a condition
        </Button>
      )}
    </section>
  );
}

function Compared({
  one: { CompareField, CompareString },
  lists,
  readOnly,
  onChange,
}: {
  one: Condition;
  lists: Given;
  readOnly: boolean;
  onChange: (text: string) => void;
}) {
  const { needs } = conditionFields[CompareField];
  if (needs === "nothing") return null;
  if (needs === "gender")
    return (
      <ChoiceField
        label="Gender"
        readOnly={readOnly}
        value={CompareString.toUpperCase()}
        choices={[
          { value: "M", text: "M" },
          { value: "F", text: "F" },
        ]}
        onChange={onChange}
      />
    );
  if (needs === "carrier")
    return (
      <PickField
        label="Carrier"
        readOnly={readOnly}
        value={Number(CompareString) || null}
        none="Pick one"
        choices={lists.Carriers.filter((one) => !one.IsHidden || one.CarrierNum === Number(CompareString)).map(
          (one) => ({
            value: one.CarrierNum,
            text: one.CarrierName,
          }),
        )}
        onChange={(next) => onChange(String(next ?? ""))}
      />
    );
  // It is the name that is compared, and a part of one can be wanted too.
  const types = needs === "billingType" ? defsOf(lists.Defs, "BillingTypes").map(({ ItemName }) => ItemName) : [];
  return (
    <>
      <TextField
        label={needs === "code" ? "Procedure code" : needs === "billingType" ? "Name or a part of it" : "Text"}
        letters={needs === "age" ? 5 : needs === "code" ? 8 : 18}
        maxLength={255}
        readOnly={readOnly}
        value={CompareString}
        onChange={onChange}
      />
      {types.length > 0 && !readOnly && (
        <ChoiceField
          label="Or take one"
          value={types.find((name) => name === CompareString) ?? null}
          choices={types.map((value) => ({ value, text: value }))}
          onChange={onChange}
        />
      )}
    </>
  );
}
