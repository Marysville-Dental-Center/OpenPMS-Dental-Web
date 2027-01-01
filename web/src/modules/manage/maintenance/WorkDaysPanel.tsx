// SPDX-License-Identifier: AGPL-3.0-or-later
// Work Days...: the weekdays that count as work days before and after the schedules that are entered (FormMaintWorkDays).
import { useApi } from "../../../app/data";
import { useForm } from "../../../app/form";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import styles from "./Maintenance.module.css";
import { hasDay, withDay } from "./schedule";
import { Weekdays } from "./Weekdays";

const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const Key = "Maintenance.WorkDays";
const Query = { Part: "Maintenance" } as const;
const title = "Maintenance Work Days";

/** Monday to Friday until somebody has chosen others. */
export function weekdaysOf(value: unknown): number {
  const days = Array.isArray(value) ? names.reduce((sum, one, day) => withDay(sum, day, value.includes(one)), 0) : 0;
  return days || 62;
}
export const namesOf = (weekdays: number): string[] => names.filter((_, day) => hasDay(weekdays, day));

export function WorkDaysPanel({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const answer = useApi("getSettingValues", { Query }, { old: { types: ["settings.*"] } });
  const stored = answer.data && {
    fields: { weekdays: weekdaysOf((answer.data.data.Values as Record<string, unknown>)[Key]) },
    etag: answer.data.etag ?? undefined,
  };
  if (stored)
    return (
      <Edit
        stored={stored}
        readAgain={async () => {
          const { data } = await answer.refetch();
          return (
            data && {
              fields: { weekdays: weekdaysOf((data.data.Values as Record<string, unknown>)[Key]) },
              etag: data.etag ?? undefined,
            }
          );
        }}
        onDone={onDone}
        onClose={onClose}
      />
    );
  const trouble = answer.error ? troubleOf(answer.error) : null;
  return (
    <Panel title={title} onClose={onClose}>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

interface Stored {
  fields: { weekdays: number };
  etag: string | undefined;
}
function Edit({
  stored,
  readAgain,
  onDone,
  onClose,
}: {
  stored: Stored;
  readAgain: () => Promise<Stored | undefined>;
  onDone: () => void;
  onClose: () => void;
}) {
  const tell = useTell();
  const { save } = useSave("updateSettingValues");
  const form = useForm({
    stored,
    isNew: false,
    check: ({ weekdays }) => ({ weekdays: weekdays === 0 ? "Please check at least one work day." : null }),
    send: ({ weekdays }, _, etag) => save({ Query, Body: { Values: { [Key]: namesOf(weekdays) } } }, { etag }),
    readAgain,
  });
  return (
    <Panel
      title={title}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      message={form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
      onSave={async () => {
        const isDone = await form.save();
        if (isDone) {
          onDone();
          tell({ kind: "done", text: "The work days are saved." });
          onClose();
        }
        return isDone;
      }}
      onClose={onClose}
    >
      <div className={styles.form}>
        <p>
          Maintenance is due on a work day. Where schedules of providers or employees are entered, these say which days
          are work days. Before and after them it is these weekdays. Holidays are never work days.
        </p>
        <Weekdays
          label="Work days"
          value={form.mine.weekdays}
          fault={form.faults.weekdays}
          onChange={form.take("weekdays")}
        />
      </div>
    </Panel>
  );
}
