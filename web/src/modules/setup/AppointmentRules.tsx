// SPDX-License-Identifier: AGPL-3.0-or-later
// Appointment Rules (FormApptRules.cs, FrmApptRuleEdit): procedures of one range can't be at the same time in two operatories.
import { type ListRows, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { useRights } from "../../app/rights";
import { useAsk } from "../../ui/Dialog";
import { Empty } from "../../ui/States";
import { type Code, codeOf } from "./codes";
import { type EditColumn, EditList } from "./EditList";
import { ListPage } from "./ListPage";
import { RecordPanel } from "./RecordPanel";
import { changed, type Table, useTable } from "./table";

type Rule = ListRows["AppointmentRules"];
const table: Table<"AppointmentRuleNum"> = {
  lists: ["AppointmentRules"],
  key: "AppointmentRuleNum",
  get: "getAppointmentRule",
  create: "createAppointmentRule",
  update: "updateAppointmentRule",
  remove: "deleteAppointmentRule",
};

export function ruleFault(
  { RuleDesc, CodeStart, CodeEnd }: Pick<Rule, "RuleDesc" | "CodeStart" | "CodeEnd">,
  codes: readonly Code[],
): string | null {
  if (!RuleDesc.trim()) return "Description not allowed to be blank.";
  return codeOf(codes, CodeStart) && codeOf(codes, CodeEnd)
    ? null
    : "Start and end codes must be valid procedure codes.";
}

const fresh = { RuleDesc: "", CodeStart: "", CodeEnd: "", IsEnabled: true };

export function AppointmentRules() {
  const { lists, error, refetch } = useLists("AppointmentRules", "ProcedureCodes");
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { save, remove, isSaving } = useTable<"AppointmentRuleNum", Rule>(table);
  const tell = useTell();
  const sure = useAsk();
  const allowed = missing("Setup");
  const mayEdit = () => !allowed.needs && !allowed.why;
  const rules = lists?.AppointmentRules ?? [];
  const codes = lists?.ProcedureCodes ?? [];
  const change = async (row: Rule, to: Partial<Rule>) => ruleFault({ ...row, ...to }, codes) ?? save(row, to);
  const erase = async (row: Rule) => {
    if (!(await sure({ title: `Delete ${row.RuleDesc}?`, text: "It can't be undone.", yes: "Delete", isDanger: true })))
      return;
    const fault = await remove(row);
    if (fault) tell({ kind: "danger", text: fault });
  };
  const add = () =>
    void open(
      <RecordPanel
        title="New Appointment Rule"
        first={fresh}
        fields={() => [
          { kind: "text", name: "RuleDesc", label: "Description", required: true },
          { kind: "text", name: "CodeStart", label: "Code Start", letters: 10, maxLength: 15 },
          { kind: "text", name: "CodeEnd", label: "Code End", letters: 10, maxLength: 15 },
          { kind: "switch", name: "IsEnabled", label: "Is Enabled" },
        ]}
        faultOf={(draft) => ruleFault(draft, codes)}
        onSave={(draft) => save(undefined, draft)}
        isSaving={isSaving}
        onClose={close}
      />,
    );
  const columns: readonly EditColumn<Rule>[] = [
    {
      id: "name",
      head: "Description",
      kind: "text",
      text: (row) => row.RuleDesc,
      mayEdit,
      onSave: (row, RuleDesc) => change(row, { RuleDesc }),
    },
    {
      id: "start",
      head: "Start Code",
      kind: "text",
      maxLength: 15,
      text: (row) => row.CodeStart,
      mayEdit,
      onSave: (row, CodeStart) => change(row, { CodeStart }),
    },
    {
      id: "end",
      head: "End Code",
      kind: "text",
      maxLength: 15,
      text: (row) => row.CodeEnd,
      mayEdit,
      onSave: (row, CodeEnd) => change(row, { CodeEnd }),
    },
    {
      id: "enabled",
      head: "Enabled",
      kind: "switch",
      isOn: (row) => row.IsEnabled,
      why: () => (mayEdit() ? undefined : "You may look at it only."),
      onChange: (row, IsEnabled) =>
        void save(row, changed({ IsEnabled }, row)).then((fault) => fault && tell({ kind: "danger", text: fault })),
    },
  ];
  return (
    <ListPage
      title="Appointment Rules"
      where="Setup > Appointments"
      about="Procedures of one rule can't be in two operatories at the same time: two people can't use the same device."
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={allowed}
      onAdd={add}
    >
      {rules.length === 0 ? (
        <Empty title="There are no rules" />
      ) : (
        <EditList
          label="Appointment Rules"
          rows={rules}
          columns={columns}
          rowKey={(row) => row.AppointmentRuleNum}
          nameOf={(row) => row.RuleDesc}
          isQuiet={(row) => !row.IsEnabled}
          menu={(row) => [
            { text: "Delete", icon: "remove", isDanger: true, ...allowed, onSelect: () => void erase(row) },
          ]}
        />
      )}
    </ListPage>
  );
}
