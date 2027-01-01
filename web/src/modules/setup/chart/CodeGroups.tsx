// SPDX-License-Identifier: AGPL-3.0-or-later
// Code Groups (FormCodeGroups.cs, FormCodeGroupEdit.cs): codes that count together in the limits of insurances. The whole list is one record.
import { useState } from "react";
import { ask as read } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField } from "../../../ui/Field";
import { Icon } from "../../../ui/Icon";
import { Mark } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { faultText, useListsAgain, useSaid } from "../asking";
import { AddCode } from "../CodesField";
import { withCode } from "../codes";
import { type EditColumn, EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { orderIn } from "../order";
import { RecordPanel } from "../RecordPanel";
import { fixedGroups, type Group, groupFault, groupQuestions, groupRow, groupsInOrder } from "./rules";

const fresh: Group = {
  CodeGroupNum: 0,
  GroupName: "",
  ProcCodes: "",
  ItemOrder: 0,
  CodeGroupFixed: "None",
  IsHidden: false,
  ShowInAgeLimit: false,
  ShowInFrequency: true,
  ShowInOther: false,
  ShowInHistory: false,
  HistProcCode: "",
  IsPerioFourQuads: false,
};

const yes = (name: "ShowInFrequency" | "ShowInAgeLimit" | "ShowInHistory" | "ShowInOther", head: string) =>
  ({
    id: name,
    head,
    width: "3.5rem",
    kind: "show",
    isExtra: name === "ShowInOther",
    show: (row) =>
      row[name] && (
        <>
          <Icon name="check" />
          <span className="only-read">Yes</span>
        </>
      ),
  }) satisfies EditColumn<Group>;

export function CodeGroups() {
  const { data, error, refetch } = useApi("getAllCodeGroups", {}, { old: { types: ["codegroup.*"] } });
  const codes = useLists("ProcedureCodes").lists?.ProcedureCodes ?? [];
  const { save, isSaving } = useSave("replaceCodeGroups");
  const reset = useSave("resetCodeGroups");
  const [withHidden, setHidden] = useState(false);
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const again = useListsAgain();
  const said = useSaid();
  const ask = useAsk();
  const all = groupsInOrder((data?.data.Items ?? []).map((one) => ({ ...fresh, ...one })));
  const mayEdit = may("Setup");

  const store = async (next: readonly Group[]): Promise<string | null> => {
    // newest: the panel gets what it was opened with, and keeps that
    const saved = await save({ Body: { Items: groupsInOrder(next).map(groupRow) } }, { etag: data?.etag });
    await refetch();
    again("CodeGroups");
    return saved.ok ? null : faultText(saved.error);
  };
  const edit = (group?: Group) =>
    void open(
      <RecordPanel<Group>
        key={group?.CodeGroupNum ?? 0}
        title={group ? "Code Group Edit" : "Add Code Group"}
        first={group ?? fresh}
        readOnly={!mayEdit}
        faultOf={(draft) => groupFault(draft, codes)}
        isSaving={isSaving}
        onClose={close}
        onSave={async (draft) => {
          for (const text of groupQuestions(draft, group))
            if (!(await ask({ title: "One question", text, yes: "Yes", no: "No" }))) return undefined;
          return store(
            group ? all.map((one) => (one.CodeGroupNum === group.CodeGroupNum ? draft : one)) : [...all, draft],
          );
        }}
        buttons={() =>
          group &&
          mayEdit && (
            <Button kind="danger" busy={isSaving} onPress={() => void remove(group)}>
              Delete
            </Button>
          )
        }
        fields={(draft) => [
          { kind: "text", name: "GroupName", label: "Group Name", required: true, maxLength: 50 },
          {
            kind: "choice",
            name: "CodeGroupFixed",
            label: "Fixed Group",
            hint: "Each only once",
            choices: fixedGroups.filter(
              ({ value }) =>
                value === "None" ||
                value === draft.CodeGroupFixed ||
                value === group?.CodeGroupFixed ||
                !all.some(({ CodeGroupFixed }) => CodeGroupFixed === value),
            ),
          },
          {
            kind: "note",
            name: "ProcCodes",
            label: "Proc Codes",
            hint: "Separated by commas, also ranges: EX101-EX104, EX110",
          },
          {
            kind: "own",
            label: "code",
            isOff: !mayEdit,
            show: (_, set) => (
              <AddCode
                label="Add a code to the group"
                codes={codes}
                onPick={(code) => set({ ProcCodes: withCode(draft.ProcCodes, code) })}
              />
            ),
          },
          { kind: "switch", name: "ShowInFrequency", label: "Show in Frequency Limitations" },
          { kind: "switch", name: "ShowInAgeLimit", label: "Show in Age Limitations" },
          { kind: "switch", name: "ShowInOther", label: "Show in Other Benefits" },
          { kind: "switch", name: "ShowInHistory", label: "Show in History", hint: "A row in Insurance History" },
          {
            kind: "text",
            name: "HistProcCode",
            label: "History Proc Code",
            maxLength: 15,
            isOff: !draft.ShowInHistory,
          },
          {
            kind: "switch",
            name: "IsPerioFourQuads",
            label: "Perio Four Quadrants",
            hint: "Four rows in Insurance History, one for each quadrant",
            isOff: !draft.ShowInHistory,
          },
          { kind: "switch", name: "IsHidden", label: "Hidden", hint: "For a group that is no longer used" },
        ]}
      />,
      { name: group?.GroupName ?? "new group" },
    );
  const remove = async (group: Group) => {
    const texts = [
      group.CodeGroupFixed !== "None" &&
        "This is a fixed code group. Sheet fields that use it will find no codes after it is deleted.",
      group.ShowInHistory &&
        "This code group is shown in Insurance History. Its row disappears when the group is deleted. Existing history procedures are kept.",
      "Not while benefits of an insurance plan use it: then hide it instead.",
    ].filter(Boolean);
    const isSure = await ask({
      title: "Delete this code group?",
      text: texts.join(" "),
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    const wrong = await store(all.filter((one) => one.CodeGroupNum !== group.CodeGroupNum));
    if (wrong) said(wrong);
    else close();
  };
  const order = async (keys: readonly number[]) => {
    const next = orderIn(
      all.map(({ CodeGroupNum }) => CodeGroupNum),
      keys,
    );
    const wrong = await store(next.flatMap((key) => all.filter((one) => one.CodeGroupNum === key)));
    if (wrong) said(wrong);
  };
  const setDefaults = async () => {
    const used = await read("getCodeGroupsReset", {}, {}).then(
      ({ data: answer }) => answer.Items.length,
      () => null,
    );
    const text = `Custom code groups will be lost. ${
      used === null
        ? ""
        : `${used} of the groups are used by benefits: these move to the default group of the same kind or name. `
    }Groups in use that have no default one are kept as hidden groups.`;
    if (!(await ask({ title: "Back to the default code groups?", text, yes: "Replace all", isDanger: true }))) return;
    const saved = await reset.save({ Body: { CodeSystem: "CDT", KeepUnmatched: true } });
    said(
      saved,
      saved.ok
        ? `${saved.data.CountCreated} groups made, ${saved.data.CountDeleted} deleted, ${saved.data.CountKeptRetired} kept as hidden ones.`
        : "",
    );
    await refetch();
    again("CodeGroups");
  };
  return (
    <ListPage
      title="Code Groups"
      where="Setup > Chart"
      about="Codes that count together in the limits of insurances."
      isReady={data !== undefined}
      error={error}
      onRetry={() => void refetch()}
      allowed={missing("Setup")}
      onAdd={() => edit()}
      actions={
        <MenuButton
          label="More for code groups"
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
      <CheckField label="Show Hidden" checked={withHidden} onChange={setHidden} />
      <EditList
        label="Code groups"
        rows={all.filter(({ IsHidden }) => withHidden || !IsHidden)}
        columns={[
          { id: "name", head: "Group Name", kind: "show", show: (row) => row.GroupName },
          {
            id: "fixed",
            head: "Fixed Group",
            kind: "show",
            isExtra: true,
            show: (row) =>
              row.CodeGroupFixed === "None" ? "" : fixedGroups.find(({ value }) => value === row.CodeGroupFixed)?.text,
          },
          { id: "codes", head: "Proc Codes", kind: "show", show: (row) => row.ProcCodes.replaceAll(",", ", ") },
          yes("ShowInFrequency", "Freq"),
          yes("ShowInAgeLimit", "Age"),
          yes("ShowInHistory", "Hist"),
          yes("ShowInOther", "Other"),
          { id: "hidden", head: "Hidden", kind: "show", show: (row) => row.IsHidden && <Mark>Hidden</Mark> },
        ]}
        rowKey={(row) => row.CodeGroupNum}
        nameOf={(row) => row.GroupName}
        isQuiet={(row) => row.IsHidden}
        onOpen={edit}
        onOrder={mayEdit ? (keys) => void order(keys) : undefined}
      />
    </ListPage>
  );
}
