// SPDX-License-Identifier: AGPL-3.0-or-later
// What is known about winning a patient back: how far it is, a note, and whether they want to be left alone (FormReactivationEdit.cs).
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, ask as read } from "../../../api/client";
import { useForm } from "../../../app/form";
import { defsOf, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { nameOf } from "../../../app/patient";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { CheckField, NoteField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import type { Lost } from "./rows";
import { StatusPanel } from "./StatusPanel";

interface Fields {
  ReactivationStatus: number | null;
  ReactivationNote: string;
  DoNotContact: boolean;
}
const fieldsOf = (one: {
  ReactivationStatus?: number | null;
  ReactivationNote?: string;
  DoNotContact?: boolean;
}): Fields => ({
  ReactivationStatus: one.ReactivationStatus || null,
  ReactivationNote: one.ReactivationNote ?? "",
  DoNotContact: one.DoNotContact ?? false,
});

export function ReactivationPanel({ row }: { row: Lost }) {
  const memory = useQueryClient();
  const ask = useAsk();
  const { close } = useSidePanel();
  const { lists } = useLists("Defs");
  /** The new status, as soon as it is saved: then the commlog about it follows. */
  const [saved, setSaved] = useState<number | null>();
  const creating = useSave("createReactivation");
  const updating = useSave("updateReactivation");
  const deleting = useSave("deleteReactivation");
  const { ReactivationNum } = row;
  const statuses = defsOf(lists?.Defs ?? [], "RecallUnschedStatus");
  const form = useForm<Fields>({
    stored: { fields: fieldsOf(row), etag: row.ETag ?? undefined },
    isNew: ReactivationNum === null,
    check: () => ({}),
    send: (mine, changes, etag) =>
      ReactivationNum === null
        ? creating.save({ Body: { PatNum: row.PatNum, ...mine } })
        : updating.save({ Path: { ReactivationNum }, Body: changes }, { etag }),
    readAgain: async () => {
      if (ReactivationNum === null) return undefined;
      try {
        const { data, etag } = await read("getReactivation", { Path: { ReactivationNum } });
        return { fields: fieldsOf(data), etag: etag ?? undefined };
      } catch (error) {
        return error instanceof ApiError && error.status === 404 ? null : undefined;
      }
    },
  });
  const { mine, before } = form;
  const reread = () => void memory.invalidateQueries({ queryKey: ["listReactivationList"] });
  const save = async () => {
    const isOther = mine.ReactivationStatus !== before.ReactivationStatus;
    if (!(await form.save())) return false;
    reread();
    // A new status is mostly because somebody has just reached them.
    if (isOther) setSaved(mine.ReactivationStatus);
    else close();
    return false;
  };
  const remove = async () => {
    if (ReactivationNum === null) return;
    const isSure = await ask({
      title: "Delete this Reactivation?",
      text: "Its status and its note are gone then. The commlogs stay.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    const isGone = await form.sendWith((_, etag) => deleting.save({ Path: { ReactivationNum } }, { etag }), {
      isAnyway: true,
    });
    if (!isGone) return;
    reread();
    close();
  };
  if (saved !== undefined)
    return (
      <StatusPanel
        rows={[{ PatNum: row.PatNum, RecallNum: null, name: nameOf(row), about: "" }]}
        isRecall={false}
        hasStatus={false}
        status={saved}
      />
    );
  return (
    <Panel
      title="Edit Reactivation"
      about={`${nameOf(row)} · last seen ${shortDate(row.DateLastSeen)}`}
      isUnsaved={form.isUnsaved}
      message={form.trouble ? <Bar kind="danger">{form.trouble}</Bar> : undefined}
      onClose={close}
      onSave={save}
      isSaving={form.isSaving}
      buttons={
        ReactivationNum !== null && (
          <Button kind="danger" onPress={() => void remove()}>
            Delete
          </Button>
        )
      }
    >
      <p>
        {row.DateTimeLastContact
          ? `Last contacted ${shortDate(row.DateTimeLastContact.slice(0, 10))}`
          : "Never contacted since then"}
      </p>
      <PickField
        label="Status"
        none="None"
        canBeNone
        value={mine.ReactivationStatus}
        choices={statuses.map((one) => ({ value: one.DefNum, text: one.ItemName }))}
        onChange={form.take("ReactivationStatus")}
      />
      <NoteField
        kind="Recall"
        label="Administrative Note"
        rows={4}
        value={mine.ReactivationNote}
        onChange={form.take("ReactivationNote")}
      />
      <CheckField label="Do Not Contact" checked={mine.DoNotContact} onChange={form.take("DoNotContact")} />
      <p>Ticked, the patient is left out of this list. The filter can show them again.</p>
    </Panel>
  );
}
