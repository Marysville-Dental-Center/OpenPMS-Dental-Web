// SPDX-License-Identifier: AGPL-3.0-or-later
// Fee Schedule Groups (FormFeeSchedGroups.cs, FormFeeSchedGroupEdit.cs).
import { useState } from "react";
import { ask as read } from "../../../api/client";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { isPrefOn, type Lists, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, TextField } from "../../../ui/Field";
import { faultText } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { type Group, groupsIn } from "../procedure-codes/fees";
import { RecordPanel } from "../RecordPanel";
import styles from "./FeeSchedules.module.css";
import { beginsAnew, type Draft, faultOf, questionOf, takenIn } from "./groupRules";

type Given = Lists<"FeeScheds" | "Clinics" | "Prefs">;

export function Groups() {
  const { lists, error, refetch } = useLists("FeeScheds", "Clinics", "Prefs");
  const answer = useApi("listFeeSchedGroups", { Query: { Limit: 1000 } });
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const [typed, setTyped] = useState("");
  const [clinic, setClinic] = useState(0);
  const own = useClinics(lists);
  const me = useApi("getAuthMe", {}).data?.data;
  // A group changes the fees of clinics that such a user may not see.
  const isRestricted = Boolean(me?.Clinics.Enabled && me.Clinics.IsRestricted);
  const groups = groupsIn(answer.data?.data.Items ?? []);
  const schedOf = (key: number) => lists?.FeeScheds.find(({ FeeSchedNum }) => FeeSchedNum === key)?.Description ?? "";
  const nameOf = (key: number) => lists?.Clinics.find(({ ClinicNum }) => ClinicNum === key)?.Abbr ?? "";
  const rows = groups
    .filter(
      (one) =>
        schedOf(one.sched).toLowerCase().includes(typed.trim().toLowerCase()) &&
        (clinic === 0 || one.clinics.includes(clinic)),
    )
    .sort((one, other) => one.name.localeCompare(other.name));
  const edit = (group?: Group) =>
    lists &&
    void open(
      <GroupPanel
        key={group?.key ?? 0}
        group={group}
        groups={groups}
        lists={lists}
        readOnly={isRestricted || !may("FeeSchedEdit")}
        onSaved={() => void answer.refetch()}
        onClose={close}
      />,
    );
  return (
    <ListPage
      title="Fee Schedule Groups"
      where="Setup > Account"
      about={
        lists && !isPrefOn(lists.Prefs, "ShowFeeSchedGroups")
          ? "Clinics that share the fees of one schedule. Groups are turned off in Preferences."
          : "Clinics that share the fees of one schedule."
      }
      isReady={lists !== undefined && answer.data !== undefined}
      error={error ?? answer.error}
      onRetry={() => {
        refetch();
        void answer.refetch();
      }}
      allowed={
        isRestricted
          ? { why: "Only users without clinic restrictions can edit Fee Schedule Groups." }
          : missing("FeeSchedEdit")
      }
      onAdd={() => edit()}
    >
      <div className={styles.sieve}>
        <TextField label="Fee Schedule" type="search" letters={18} value={typed} onChange={setTyped} />
        <ChoiceField
          label="Clinic"
          value={clinic}
          choices={[
            { value: 0, text: "All" },
            ...(own?.shown ?? []).map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
          ]}
          onChange={setClinic}
        />
      </div>
      {rows.length === 0 && <p>There are no groups{groups.length > 0 && " with these choices"}.</p>}
      {rows.length > 0 && (
        <EditList
          label="Fee schedule groups"
          rows={rows}
          columns={[
            { id: "name", head: "Group Name", kind: "show", show: (row) => row.name },
            { id: "sched", head: "Fee Schedule", kind: "show", show: (row) => schedOf(row.sched) },
            {
              id: "clinics",
              head: "Clinics",
              kind: "show",
              show: (row) => row.clinics.map(nameOf).filter(Boolean).join(", "),
            },
          ]}
          rowKey={(row) => row.key}
          nameOf={(row) => row.name}
          onOpen={edit}
        />
      )}
    </ListPage>
  );
}

function GroupPanel({
  group,
  groups,
  lists,
  readOnly,
  onSaved,
  onClose,
}: {
  group: Group | undefined;
  groups: readonly Group[];
  lists: Given;
  readOnly: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [first] = useState<Draft>({
    name: group?.name ?? "",
    sched: group?.sched ?? null,
    clinics: group?.clinics ?? [],
    from: 0,
  });
  const ask = useAsk();
  const save = useSave("saveFeeSchedGroup");
  const erase = useSave("deleteFeeSchedGroup");
  const clinics = useClinics(lists);
  const nameOf = (key: number) => lists.Clinics.find(({ ClinicNum }) => ClinicNum === key)?.Abbr ?? `Clinic ${key}`;
  const taken = (draft: Draft) => takenIn(groups, group?.key ?? 0, draft.sched);
  const version = async () => {
    if (!group) return null;
    const { data, etag } = await read("getFeeSchedGroup", { Path: { FeeSchedGroupNum: group.key } }, {});
    const [now] = groupsIn([data]);
    if (JSON.stringify(now) !== JSON.stringify(group))
      throw new Error("Someone else has changed this group just now. Close it, look at it, and change it again.");
    return etag;
  };
  const versionOr = async (): Promise<{ etag: string | null } | { fault: string }> => {
    try {
      return { etag: await version() };
    } catch (error) {
      return { fault: error instanceof Error && error.name === "Error" ? error.message : faultText(error) };
    }
  };
  const store = async (draft: Draft): Promise<string | null | undefined> => {
    const text = questionOf(group, draft);
    if (text && !(await ask({ title: "Change the fees?", text, yes: "Continue" }))) return undefined;
    const now = await versionOr();
    if ("fault" in now) return now.fault;
    const Body = {
      ...(group && { FeeSchedGroupNum: group.key }),
      Description: draft.name,
      FeeSchedNum: draft.sched ?? 0,
      ClinicNums: [...draft.clinics],
      ...(beginsAnew(group, draft) && { CopyFromClinicNum: draft.from || null }),
    };
    const saved = await save.save({ Body }, { etag: now.etag });
    onSaved();
    return saved.ok ? null : faultText(saved.error);
  };
  const [fault, setFault] = useState<string | null>(null);
  const remove = async () => {
    if (!group) return;
    const text = "The clinics keep the fees they have.";
    const title = "Are you sure you want to delete this Fee Schedule Group?";
    if (!(await ask({ title, text, yes: "Delete", isCareful: true }))) return;
    const now = await versionOr();
    if ("fault" in now) return setFault(now.fault);
    const saved = await erase.save({ Path: { FeeSchedGroupNum: group.key } }, { etag: now.etag });
    onSaved();
    if (saved.ok) onClose();
    else setFault(faultText(saved.error));
  };
  const scheds = lists.FeeScheds.filter(
    ({ IsGlobal, IsHidden, FeeSchedNum }) => (!IsGlobal && !IsHidden) || FeeSchedNum === group?.sched,
  );
  return (
    <RecordPanel<Draft>
      title={group ? "Fee Schedule Group Edit" : "Add Fee Schedule Group"}
      first={first}
      readOnly={readOnly}
      faultOf={(draft) => faultOf(draft, taken(draft), nameOf)}
      onSave={store}
      isSaving={save.isSaving}
      onClose={onClose}
      buttons={() =>
        group &&
        !readOnly && (
          <Button kind="danger" busy={erase.isSaving} onPress={() => void remove()}>
            Delete
          </Button>
        )
      }
      fields={(draft) => {
        const others = taken(draft);
        const free = (clinics?.shown ?? []).filter(
          ({ ClinicNum }) => !others.has(ClinicNum) && !draft.clinics.includes(ClinicNum),
        );
        // every clinic: why one can't be chosen is said of each.
        const gone = lists.Clinics.filter(({ ClinicNum, IsHidden }) => !IsHidden && others.has(ClinicNum));
        return [
          { kind: "text", name: "name", label: "Description", required: true },
          {
            kind: "record",
            name: "sched",
            label: "Fee Schedule",
            hint: "Global ones can't have groups",
            choices: scheds.map(({ FeeSchedNum, Description, IsHidden }) => ({
              value: FeeSchedNum,
              text: IsHidden ? `${Description} (Hidden)` : Description,
            })),
          },
          {
            kind: "own",
            label: "clinics",
            show: (_, set) => (
              <div className={styles.clinics}>
                <section aria-label="Clinics in the group">
                  <h3>Clinics in the group</h3>
                  <ul>
                    {draft.clinics.map((key) => (
                      <li key={key}>
                        {nameOf(key)}
                        {!readOnly && (
                          <Button
                            kind="subtle"
                            icon="close"
                            iconOnly
                            onPress={() =>
                              set({
                                clinics: draft.clinics.filter((one) => one !== key),
                                ...(draft.from === key && { from: 0 }),
                              })
                            }
                          >
                            {`Take out ${nameOf(key)}`}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
                {!readOnly && (
                  <section aria-label="Available Clinics">
                    <h3>Available Clinics</h3>
                    {draft.sched ? (
                      <ul>
                        {free.map(({ ClinicNum, Abbr }) => (
                          <li key={ClinicNum}>
                            {Abbr}
                            <Button
                              kind="subtle"
                              icon="add"
                              iconOnly
                              onPress={() => set({ clinics: [...draft.clinics, ClinicNum] })}
                            >
                              {`Add ${Abbr}`}
                            </Button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className={styles.quiet}>Please select a fee schedule before selecting clinics.</p>
                    )}
                  </section>
                )}
                {gone.length > 0 && (
                  <p className={styles.quiet}>
                    {`Not offered, as they are in another group of this fee schedule: ${gone
                      .map(({ Abbr }) => Abbr)
                      .join(", ")}`}
                  </p>
                )}
              </div>
            ),
          },
          {
            kind: "choice",
            name: "from",
            label: "Fees of the group at the beginning",
            hint: "All its clinics get them",
            isOff: readOnly || draft.clinics.length === 0 || !beginsAnew(group, draft),
            choices: [
              { value: 0, text: "The default fees of the schedule" },
              ...draft.clinics.map((key) => ({ value: key, text: `Those of ${nameOf(key)}` })),
            ],
          },
        ];
      }}
    >
      {fault && <p role="alert">{fault}</p>}
      {group && (
        <p className={styles.quiet}>
          Clinics you add get the fees of the group. Clinics you take out keep the fees they have.
        </p>
      )}
    </RecordPanel>
  );
}
