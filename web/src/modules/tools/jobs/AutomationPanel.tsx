// SPDX-License-Identifier: AGPL-3.0-or-later
// Family Balancer Automation Settings (FrmFamilyBalancerSetup), a panel beside the balancer.
import { useState } from "react";
import { ApiError } from "../../../api/client";
import { type Lists, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, RadioField, TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import { TimeField } from "../../../ui/TimeField";
import { ifRead } from "../../../ui/wrong";
import styles from "../Tools.module.css";
import { Trouble } from "../ToolsFrame";
import {
  asksToDelete,
  automationOf,
  daysFault,
  deletesText,
  faultOf,
  itemsOf,
  lastRunOf,
  storedOf,
} from "./automation";
import { type Ending, endingOf } from "./Job";
import { useMayDelete } from "./useMayDelete";

const title = "Family Balancer Automation Settings";

export function AutomationPanel({ onClose }: { onClose: () => void }) {
  const { lists, error, refetch } = useLists("Prefs");
  if (lists) return <Settings prefs={lists.Prefs} onClose={onClose} />;
  return (
    <Panel title={title} isNarrow onClose={onClose}>
      {error ? <Trouble error={error} onRetry={refetch} /> : <Loading />}
    </Panel>
  );
}

function Settings({ prefs, onClose }: { prefs: Lists<"Prefs">["Prefs"]; onClose: () => void }) {
  const ask = useAsk();
  const tell = useTell();
  const { save, isSaving } = useSave("savePreferences");
  // As they were when the panel opened: what a colleague changes meanwhile is refused by the server.
  const [stored] = useState(() => storedOf(prefs));
  const [now, setNow] = useState(() => automationOf(stored));
  const [trouble, setTrouble] = useState<Ending | null>(null);
  const mayDelete = useMayDelete();
  const set = (change: Partial<typeof now>) => setNow((old) => ({ ...old, ...change }));
  const items = itemsOf(stored, now);
  const lastRun = lastRunOf(prefs);

  const onSave = async (): Promise<boolean> => {
    setTrouble(null);
    const fault = faultOf(now);
    if (fault) {
      setTrouble({ kind: "danger", text: fault });
      return false;
    }
    if (asksToDelete(stored, now)) {
      const text = deletesText(now, lastRun);
      if (!(await ask({ title: "Delete all transfers at each run?", text, yes: "Save", isDanger: true }))) return false;
    }
    if (items.length > 0) {
      const saved = await save({ Body: { Items: items } });
      if (!saved.ok) {
        const isTheirs = saved.error instanceof ApiError && saved.error.code === "changed_elsewhere";
        setTrouble(
          isTheirs
            ? {
                kind: "danger",
                text: "Someone else has changed these settings meanwhile, so nothing was saved. Close this and open it again to see theirs.",
              }
            : endingOf(saved.error, "Close this and open it again: then you see what is stored."),
        );
        return false;
      }
      tell({ kind: "done", text: "The settings are saved." });
    }
    onClose();
    return true;
  };
  return (
    <Panel
      title={title}
      isNarrow
      isUnsaved={items.length > 0}
      isSaving={isSaving}
      message={trouble && <Bar kind={trouble.kind}>{trouble.text}</Bar>}
      onSave={onSave}
      onClose={onClose}
    >
      <div className={styles.stack}>
        <CheckField label="Enabled" checked={now.isEnabled} onChange={(isEnabled) => set({ isEnabled })} />
        <TimeField label="Time to Run" value={now.time} onChange={ifRead((time) => set({ time }))} />
        <RadioField
          label="Income Transfers"
          value={now.logic}
          choices={[
            { value: "Fifo", text: "Use FIFO" },
            { value: "Rigorous", text: "Use Rigorous" },
          ]}
          onChange={(logic) => set({ logic })}
        />
        <RadioField
          label="Changed Since Date"
          value={now.since}
          choices={[
            { value: "LastRun", text: `Last Run Date (${lastRun ?? "never: then every family"})` },
            { value: "Days", text: "Days Before Today" },
          ]}
          onChange={(since) => set({ since })}
        />
        <TextField
          label="Days Before Today"
          inputMode="numeric"
          value={now.days}
          readOnly={now.since === "LastRun"}
          fault={daysFault(now)}
          onChange={(days) => set({ days })}
        />
        <CheckField
          label="Delete All Transfers"
          checked={now.deletes}
          // What is on can be turned off with any server.
          readOnly={!mayDelete && !now.deletes}
          onChange={(deletes) => set({ deletes })}
        />
        {!mayDelete && <p>Delete All Transfers comes with a later version of the server.</p>}
      </div>
    </Panel>
  );
}
