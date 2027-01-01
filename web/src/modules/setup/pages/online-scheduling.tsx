// SPDX-License-Identifier: AGPL-3.0-or-later
// Online Scheduling (FrmSchedulingRules.xaml.cs): the rule sets by which patients book on the website, and the one that is open below them.
import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { Nothing } from "../../../ui/States";
import { faultText, versionShown } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { SetupFrame } from "../SetupFrame";
import { Editor } from "../scheduling/Editor";
import { openText, type Rule, whoText } from "../scheduling/rule";

export default function OnlineScheduling() {
  const answer = useApi("listSchedulingRules", {}, { old: { types: ["scheduling.rule.*"] } });
  const { lists, error, refetch } = useLists(
    "AppointmentTypes",
    "Clinics",
    "Defs",
    "Operatories",
    "Prefs",
    "ProcedureCodes",
    "Providers",
  );
  const clinics = useClinics(lists);
  const { mayLeave } = useSidePanel();
  const [now, setNow] = useState<{ rule: Rule | null; etag: string | null; key: number } | null>(null);
  const change = useSave("updateSchedulingRule");
  const erase = useSave("deleteSchedulingRule");
  const { missing, may } = useRights();
  const ask = useAsk();
  const tell = useTell();
  const allowed = missing("PatientServicesSetup");
  const rules = (answer.data?.data.Items ?? []).toSorted((one, other) => one.Name.localeCompare(other.Name));
  const say = (fault: unknown) => tell({ kind: "danger", text: faultText(fault) });

  /** As it is stored at this moment: the list may be older. */
  const read = async (rule: Rule) => {
    try {
      return await askApi("getSchedulingRule", { Path: { RuleNum: rule.RuleNum } });
    } catch (fault) {
      say(fault);
      void answer.refetch();
      return null;
    }
  };
  const open = async (rule: Rule | null) => {
    if (!(await mayLeave())) return;
    if (!rule) return setNow({ rule: null, etag: null, key: Date.now() });
    const fresh = await read(rule);
    if (fresh) setNow({ rule: fresh.data, etag: fresh.etag, key: Date.now() });
  };
  const turn = async (rule: Rule, IsEnabled: boolean) => {
    const fresh = await read(rule);
    if (!fresh) return;
    const saved = await change.save({ Path: { RuleNum: rule.RuleNum }, Body: { IsEnabled } }, { etag: fresh.etag });
    if (!saved.ok) say(saved.error);
    void answer.refetch();
  };
  const remove = async (rule: Rule) => {
    const text = `${rule.Name}. Online booking for its clinic and the people it lets book stops until another enabled rule set covers them.`;
    if (!(await ask({ title: "Delete this rule set?", text, yes: "Delete", isDanger: true }))) return;
    const fresh = await versionShown<object>(
      () => askApi("getSchedulingRule", { Path: { RuleNum: rule.RuleNum } }),
      rule,
    );
    if (fresh.fault) {
      tell({ kind: "danger", text: fresh.fault });
      return void answer.refetch();
    }
    const saved = await erase.save({ Path: { RuleNum: rule.RuleNum } }, { etag: fresh.etag });
    if (!saved.ok) say(saved.error);
    else if (now?.rule?.RuleNum === rule.RuleNum) setNow(null);
    void answer.refetch();
  };
  return (
    <SetupFrame>
      <ListPage
        title="Online Scheduling"
        where="Setup > Appointments"
        about="Patients and staff book online under the enabled rule set of their clinic."
        isReady={answer.data !== undefined && lists !== undefined && clinics !== undefined}
        error={answer.error ?? error}
        onRetry={() => {
          void answer.refetch();
          refetch();
        }}
        allowed={allowed}
        onAdd={() => void open(null)}
      >
        {rules.length === 0 ? (
          <Nothing>There is no rule set yet: nobody can book online.</Nothing>
        ) : (
          <EditList
            label="Rule sets"
            rows={rules}
            rowKey={({ RuleNum }) => RuleNum}
            nameOf={({ Name }) => Name}
            now={now?.rule?.RuleNum}
            isQuiet={({ IsEnabled }) => !IsEnabled}
            onOpen={(rule) => void open(rule)}
            columns={[
              { id: "name", head: "Name", kind: "show", show: ({ Name }) => Name },
              {
                id: "on",
                head: "Enabled",
                width: "5rem",
                kind: "switch",
                isOn: ({ IsEnabled }) => IsEnabled,
                why: () =>
                  may("PatientServicesSetup") ? undefined : "It needs the permission Patient Services Setup.",
                onChange: (rule, isOn) => void turn(rule, isOn),
              },
              ...(clinics?.isOn
                ? ([
                    {
                      id: "clinic",
                      head: "Clinic",
                      kind: "show",
                      show: ({ ClinicNum = null }: Rule) => (ClinicNum ? clinics.nameOf(ClinicNum) : "All clinics"),
                    },
                  ] as const)
                : []),
              { id: "who", head: "Who may book", kind: "show", show: ({ Audiences }) => whoText(Audiences) },
              { id: "days", head: "Open days", kind: "show", isExtra: true, show: ({ Days }) => openText(Days) },
            ]}
            menu={(rule) => [{ text: "Delete", isDanger: true, ...allowed, onSelect: () => void remove(rule) }]}
          />
        )}
      </ListPage>
      {now && lists && clinics && (
        <Editor
          key={now.key}
          rule={now.rule}
          etag={now.etag}
          lists={lists}
          clinics={clinics}
          readOnly={!may("PatientServicesSetup")}
          onSaved={() => {
            setNow(null);
            void answer.refetch();
          }}
          onClose={() => void mayLeave().then((isSure) => isSure && setNow(null))}
        />
      )}
    </SetupFrame>
  );
}
