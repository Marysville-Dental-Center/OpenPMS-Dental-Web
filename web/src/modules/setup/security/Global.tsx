// SPDX-License-Identifier: AGPL-3.0-or-later
// Global Security Settings (FormGlobalSecurity.cs), and the global lock with its own button (FormSecurityLock.cs).
import { useState } from "react";
import { type Lists, prefOf } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card, Facts } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useChoose } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import { Loading } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import { groupsShown } from "../preferences/edit";
import { securityPage } from "../preferences/pages";
import { Changed, Groups } from "../preferences/Settings";
import { usePreferences } from "../preferences/usePreferences";
import { RecordPanel } from "../RecordPanel";
import styles from "./Security.module.css";
import { dateOf } from "./tree";

type Prefs = Lists<"Prefs">["Prefs"];

export function Global() {
  const settings = usePreferences("SecurityAdmin");
  if (!settings.lists) return settings.error ? <p role="alert">{faultText(settings.error)}</p> : <Loading />;
  return (
    <>
      {settings.isLocked && (
        <p className={styles.hint}>You may look at it only: it needs the permission Security Admin.</p>
      )}
      <Lock prefs={settings.lists.Prefs} />
      <Groups groups={groupsShown(securityPage, settings.see)} settings={settings} />
      <Changed settings={settings} />
    </>
  );
}

function Lock({ prefs }: { prefs: Prefs }) {
  const { open, close } = useSidePanel();
  const { missing } = useRights();
  const date = dateOf(prefOf(prefs, "SecurityLockDate"));
  const days = Number(prefOf(prefs, "SecurityLockDays"));
  const isCentral = prefOf(prefs, "CentralManagerSecurityLock") === "1";
  return (
    <Card
      title="Global Lock"
      actions={
        <Button
          {...missing("SecurityAdmin")}
          {...(isCentral && {
            why: "The global lock is set from the Central Management Tool and cannot be changed here.",
          })}
          onPress={() => void open(<LockPanel prefs={prefs} onClose={close} />, { name: "lock" })}
        >
          Change
        </Button>
      }
    >
      <Facts
        facts={[
          { name: "Lock Date", value: date ? shortDate(date) : "None" },
          { name: "Lock Days", value: days > 0 ? String(days) : "None" },
          {
            name: "Lock includes administrators",
            value: prefOf(prefs, "SecurityLockIncludesAdmin") === "1" ? "Yes" : "No",
          },
          {
            name: "Payment plans are not affected by the global lock",
            value: prefOf(prefs, "PayPlansIncludeInGlobalLock") === "0" ? "Yes" : "No",
          },
        ]}
      />
    </Card>
  );
}

interface Draft {
  date: string | null;
  days: string;
  hasAdmin: boolean;
  isWithoutPlans: boolean;
}
const manyDays = 3650;

function LockPanel({ prefs, onClose }: { prefs: Prefs; onClose: () => void }) {
  const { save, isSaving } = useSave("savePreferences");
  const again = useListsAgain();
  const choose = useChoose();
  const [typed, setTyped] = useState<string | null>(null);
  const days = Number(prefOf(prefs, "SecurityLockDays"));
  const first: Draft = {
    date: dateOf(prefOf(prefs, "SecurityLockDate")),
    days: days > 0 ? String(days) : "",
    hasAdmin: prefOf(prefs, "SecurityLockIncludesAdmin") === "1",
    isWithoutPlans: prefOf(prefs, "PayPlansIncludeInGlobalLock") === "0",
  };
  const store = async (draft: Draft): Promise<string | null | undefined> => {
    let count = Number(draft.days || 0);
    if (count > manyDays) {
      const text = "Lock days set to greater than ten years, would you like to disable lock days instead?";
      const choices = [
        { value: "none", label: "Disable lock days" },
        { value: "keep", label: "Keep the number" },
      ];
      const answer = await choose({ title: "Lock Days", text, choices });
      if (!answer) return undefined;
      if (answer === "none") count = 0;
    }
    const wanted: Record<string, string> = {
      ...(draft.date !== first.date && { SecurityLockDate: draft.date ?? "0001-01-01" }),
      ...(String(count) !== (first.days || "0") && { SecurityLockDays: String(count) }),
      ...(draft.hasAdmin !== first.hasAdmin && { SecurityLockIncludesAdmin: draft.hasAdmin ? "1" : "0" }),
      ...(draft.isWithoutPlans !== first.isWithoutPlans && {
        PayPlansIncludeInGlobalLock: draft.isWithoutPlans ? "0" : "1",
      }),
    };
    const Items = Object.entries(wanted).map(([PrefName, ValueString]) => ({
      PrefName,
      ValueString,
      ValueOld: prefs.find((one) => one.PrefName === PrefName)?.ValueString ?? null,
    }));
    if (Items.length === 0) return null;
    const saved = await save({ Body: { Items } });
    again("Prefs");
    return saved.ok ? null : faultText(saved.error);
  };
  return (
    <RecordPanel<Draft>
      title="Lock Date"
      about="Nobody changes what is older, whatever their permissions say"
      first={first}
      faultOf={({ days }) => typed ?? (/^\d{0,6}$/.test(days.trim()) ? null : "Invalid number of days.")}
      onSave={store}
      isSaving={isSaving}
      onClose={onClose}
      fields={(draft) => [
        {
          kind: "own",
          label: "lock",
          show: (_, set) => (
            <div className={styles.beside}>
              <DateField
                label="Lock Date"
                value={draft.date}
                fault={typed}
                onChange={(date, fault) => {
                  setTyped(fault);
                  // One or the other.
                  set({ date, ...(date && { days: "" }) });
                }}
              />
              <TextField
                label="Lock Days"
                inputMode="numeric"
                value={draft.days}
                hint="1 is today only. Both blank: no lock"
                onChange={(days) => {
                  setTyped(null);
                  set({ days, date: null });
                }}
              />
            </div>
          ),
        },
        { kind: "switch", name: "hasAdmin", label: "Lock includes administrators" },
        { kind: "switch", name: "isWithoutPlans", label: "Payment plans are not affected by the global lock" },
      ]}
    />
  );
}
