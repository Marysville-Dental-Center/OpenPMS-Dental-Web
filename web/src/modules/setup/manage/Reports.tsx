// SPDX-License-Identifier: AGPL-3.0-or-later
// Report Setup (FormReportSetup.cs, UserControlReportSetup.cs): the names, the order and the favorites of the reports, which group may run
// them, and the choices for reports.
import { useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { CheckField, ChoiceField, TextField } from "../../../ui/Field";
import { Segments } from "../../../ui/Segments";
import { Failed, Loading } from "../../../ui/States";
import { faultText, useListsAgain, useSaid } from "../asking";
import { EditList } from "../EditList";
import { has } from "../lists/rules";
import styles from "../Setup.module.css";
import { PreferencePage } from "./PreferencePage";
import { reportsPage } from "./pages";
import {
  type Allowed,
  allowedOf,
  categoryText,
  inCategories,
  isAllowed,
  ownName,
  placesChanged,
  type Report,
  toggled,
} from "./reportRules";

type View = "reports" | "misc";
const views: readonly { value: View; text: string }[] = [
  { value: "reports", text: "Reports" },
  { value: "misc", text: "Misc Settings" },
];

export function Reports() {
  const [address, setAddress] = useAddress();
  const view: View = address.view === "misc" ? "misc" : "reports";
  return (
    <>
      <div className={styles.line}>
        <div>
          <h2>Report Setup</h2>
          <p className={styles.quiet}>Setup &gt; Manage &gt; Reports</p>
        </div>
        <Segments
          label="Part"
          value={view}
          segments={views}
          onChange={(next) => setAddress({ view: next === "misc" ? next : undefined })}
        />
      </div>
      {view === "misc" ? <PreferencePage page={reportsPage} /> : <Listed />}
    </>
  );
}

/** Each change counts at once. */
function Listed() {
  const answer = useApi("getAllDisplayReports", {}, { old: { types: ["displayreport.*"] } });
  const { lists } = useLists("UserGroups", "Prefs", "PatFieldDefs");
  const { missing, may } = useRights();
  const { save, isSaving } = useSave("setDisplayReports");
  const granting = useSave("setItemPermissions");
  const again = useListsAgain();
  const said = useSaid();
  const tell = useTell();
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState<number | null>(null);
  const isAdmin = may("SecurityAdmin");
  const groups = (lists?.UserGroups ?? []).toSorted((one, other) =>
    one.Description.localeCompare(other.Description, "en-US"),
  );
  const group = chosen ?? groups[0]?.UserGroupNum ?? 0;
  const grants = useApi(
    "listGroupPermissions",
    { Query: { UserGroupNum: group, Limit: 1000 } },
    { isOn: isAdmin && group > 0, old: { types: ["grouppermission.*"] } },
  );
  if (!answer.data)
    return answer.error ? (
      <Failed title={faultText(answer.error)} onRetry={() => void answer.refetch()} />
    ) : (
      <Loading />
    );
  const allowed = missing("Setup");
  const readOnly = Boolean(allowed.needs || allowed.why);
  const { etag, data } = answer.data;
  const hasArizona = (data.Items as readonly Report[]).some(
    ({ Category, IsHidden }) => Category === "ArizonaPrimaryCare" && !IsHidden,
  );
  const all = inCategories(data.Items as readonly Report[], hasArizona);
  const rows = all.filter((one) => has([one.Description, ownName(one.InternalName)], typed));
  const store = async (Items: readonly { DisplayReportNum: number }[]): Promise<string | null> => {
    if (Items.length === 0) return null;
    const saved = await save({ Body: { Items: [...Items] } }, { etag });
    await answer.refetch();
    again("DisplayReports");
    return saved.ok ? null : faultText(saved.error);
  };
  const put = async (row: Report, change: Partial<Report>) => {
    const fault = await store([{ DisplayReportNum: row.DisplayReportNum, ...change }]);
    if (fault) tell({ kind: "danger", text: fault });
  };
  const now: Allowed | null =
    isAdmin && grants.data ? allowedOf(grants.data.data.Items.filter(({ PermType }) => PermType === "Reports")) : null;
  const allow = async (next: Allowed) => {
    if (!now) return;
    const Groups = [
      {
        UserGroupNum: group,
        FKeys: [...next.keys],
        IsAll: next.isAll,
        FKeysOld: now.isAll ? [] : [...now.keys],
        IsAllOld: now.isAll,
      },
    ];
    said(await granting.save({ Body: { PermType: "Reports", Groups } }));
    await grants.refetch();
    again("GroupPermissions");
  };
  const keys = all.map(({ DisplayReportNum }) => DisplayReportNum);
  const why = readOnly ? "You may look at it only." : undefined;
  const groupName = groups.find(({ UserGroupNum }) => UserGroupNum === group)?.Description ?? "";
  return (
    <Card title="Reports">
      <div className={styles.line}>
        <TextField label="Search" type="search" letters={20} value={typed} onChange={setTyped} />
        {isAdmin && group > 0 && (
          <>
            <ChoiceField
              label="User Group"
              value={group}
              choices={groups.map(({ UserGroupNum, Description }) => ({ value: UserGroupNum, text: Description }))}
              onChange={setChosen}
            />
            {now && (
              <>
                <span role="status">{`Reports allowed: ${keys.filter((one) => isAllowed(now, one)).length} / ${keys.length}`}</span>
                <Button onPress={() => void allow({ isAll: false, keys: [] })}>Set None</Button>
                <Button onPress={() => void allow({ isAll: true, keys: [] })}>Set All</Button>
              </>
            )}
          </>
        )}
      </div>
      <EditList<Report>
        label="Reports"
        rows={rows}
        rowKey={({ DisplayReportNum }) => DisplayReportNum}
        nameOf={({ Description }) => Description}
        headOf={categoryText}
        isQuiet={({ IsHidden }) => IsHidden}
        {...(!readOnly &&
          !typed &&
          !isSaving && {
            onOrder: (next: readonly number[]) =>
              void store(placesChanged(rows, next)).then((text) => text && tell({ kind: "danger", text })),
          })}
        columns={[
          {
            id: "name",
            head: "Display Name",
            kind: "text",
            text: ({ Description }) => Description,
            mayEdit: () => !readOnly,
            onSave: async ({ DisplayReportNum }, text) =>
              text.trim()
                ? store([{ DisplayReportNum, Description: text.trim() } as { DisplayReportNum: number }])
                : "The name can't be blank.",
          },
          {
            id: "own",
            head: "Report",
            kind: "show",
            isExtra: true,
            show: ({ InternalName }) => ownName(InternalName),
          },
          {
            id: "favorite",
            head: "Favorite",
            width: "5rem",
            kind: "switch",
            isOn: ({ IsVisibleInSubMenu }) => IsVisibleInSubMenu,
            why: () => why,
            // A favorite isn't hidden.
            onChange: (row, isOn) => void put(row, { IsVisibleInSubMenu: isOn, ...(isOn && { IsHidden: false }) }),
          },
          {
            id: "hidden",
            head: "Hidden",
            width: "5rem",
            kind: "switch",
            isOn: ({ IsHidden }) => IsHidden,
            why: () => why,
            onChange: (row, isOn) => void put(row, { IsHidden: isOn, ...(isOn && { IsVisibleInSubMenu: false }) }),
          },
          ...(now
            ? [
                {
                  id: "allowed",
                  head: "Allowed",
                  width: "5rem",
                  kind: "show" as const,
                  show: ({ DisplayReportNum, Description }: Report) => (
                    <CheckField
                      label={`${Description} is allowed for ${groupName}`}
                      labelHidden
                      checked={isAllowed(now, DisplayReportNum)}
                      onChange={() => void allow(toggled(now, DisplayReportNum, keys))}
                    />
                  ),
                },
              ]
            : []),
        ]}
      />
      {rows.length === 0 && <p className={styles.quiet}>None of them fits.</p>}
    </Card>
  );
}
