// SPDX-License-Identifier: AGPL-3.0-or-later
// Who sees which rules of decision support, and who may change them (FormCDSSetup.cs). Each switch counts at once.
import { useQueryClient } from "@tanstack/react-query";
import { useLists } from "../../../app/lists";
import { useSave } from "../../../app/saving";
import { useSaid } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { useMayEdit } from "./Triggers";
import { type CdsUser, useCdsUsers } from "./tables";

const switches = [
  ["ShowCDS", "Show CDS"],
  ["SetupCDS", "Edit CDS"],
  ["ShowInfobutton", "Show i"],
  ["EditBibliography", "Source"],
  ["ProblemCDS", "Problem"],
  ["MedicationCDS", "Medication"],
  ["AllergyCDS", "Allergy"],
  ["DemographicCDS", "Demographic"],
  ["LabTestCDS", "Labs"],
  ["VitalCDS", "Vitals"],
] as const;

export function CdsUsers() {
  const memory = useQueryClient();
  const answer = useCdsUsers();
  const { lists, error, refetch } = useLists("Userods", "UserGroups", "UserGroupAttaches");
  const { blocked } = useMayEdit();
  const { save } = useSave("saveCdsPermissions");
  const said = useSaid();
  const rights = new Map(answer.data?.data.Items.map((one) => [one.UserNum, one]));
  const rows = (lists?.Userods ?? [])
    .filter((one) => !one.IsHidden)
    .toSorted((one, other) => one.UserName.localeCompare(other.UserName, "en"));
  const groupOf = (UserNum: number) => {
    const own = new Set(
      lists?.UserGroupAttaches.filter((one) => one.UserNum === UserNum).map((one) => one.UserGroupNum),
    );
    return lists?.UserGroups.find((one) => own.has(one.UserGroupNum))?.Description;
  };
  const set = async (UserNum: number, change: Omit<Partial<CdsUser>, "UserNum">) => {
    said(await save({ Body: { Items: [{ ...change, UserNum }] } }));
    void memory.invalidateQueries({ queryKey: ["listCDSPermissions"] });
  };
  const why = blocked.needs ? `You need the permission "${blocked.needs}".` : blocked.why;
  return (
    <ListPage
      title="CDS Users"
      where="Setup > Chart > EHR > CDS Triggers"
      about="Show CDS is needed to see anything; the kinds say of what. Show i shows where to read more, and Source lets somebody change a trigger's instructions and bibliography."
      isReady={answer.data !== undefined && lists !== undefined}
      error={answer.error ?? error}
      onRetry={() => {
        refetch();
        void answer.refetch();
      }}
    >
      <EditList
        label="CDS Users"
        rows={rows}
        rowKey={(row) => row.UserNum}
        nameOf={(row) => row.UserName}
        columns={[
          { id: "user", head: "User Name", kind: "show", show: (row) => row.UserName },
          { id: "group", head: "Group Name", kind: "show", isExtra: "wide", show: (row) => groupOf(row.UserNum) },
          ...switches.map(([name, head]) => ({
            id: name,
            head,
            kind: "switch" as const,
            isOn: (row: (typeof rows)[number]) => rights.get(row.UserNum)?.[name] ?? false,
            why: () => why,
            onChange: (row: (typeof rows)[number], isOn: boolean) => void set(row.UserNum, { [name]: isOn }),
          })),
        ]}
      />
    </ListPage>
  );
}
